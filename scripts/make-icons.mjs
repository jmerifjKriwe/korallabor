// Erzeugt die PWA-Icons als PNGs ohne externe Abhängigkeiten.
// Aufruf: node scripts/make-icons.mjs

import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { deflateSync } from 'node:zlib'

const BG = [0x09, 0x15, 0x1c]
const CORAL = [0xff, 0x7d, 0x5c]
const CORAL_LIGHT = [0xff, 0xa8, 0x8a]
const TEAL = [0x2d, 0xd4, 0xbf]

const crcTable = (() => {
  const t = new Int32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c
  }
  return t
})()

function crc32(buf) {
  let c = ~0
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8)
  return ~c >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const t = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])))
  return Buffer.concat([len, t, data, crc])
}

function encodePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  const stride = width * 4
  const raw = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y++) rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride)
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ])
}

const SS = 4 // Supersampling

function makeCanvas(size) {
  const n = size * SS
  const buf = new Uint8Array(n * n * 4)
  for (let i = 0; i < n * n; i++) {
    buf[i * 4] = BG[0]
    buf[i * 4 + 1] = BG[1]
    buf[i * 4 + 2] = BG[2]
    buf[i * 4 + 3] = 255
  }
  return { n, buf, size }
}

function blend(c, i, color, alpha) {
  const b = c.buf
  b[i * 4] = Math.round(color[0] * alpha + b[i * 4] * (1 - alpha))
  b[i * 4 + 1] = Math.round(color[1] * alpha + b[i * 4 + 1] * (1 - alpha))
  b[i * 4 + 2] = Math.round(color[2] * alpha + b[i * 4 + 2] * (1 - alpha))
}

const mapPoint = (c, x, y, scale) => [c.n / 2 + (x - 256) * scale * SS, c.n / 2 + (y - 256) * scale * SS]

function circle(c, x, y, r, color, scale) {
  const [cx, cy] = mapPoint(c, x, y, scale)
  const rr = r * scale * SS
  const x0 = Math.max(0, Math.floor(cx - rr)),
    x1 = Math.min(c.n - 1, Math.ceil(cx + rr))
  const y0 = Math.max(0, Math.floor(cy - rr)),
    y1 = Math.min(c.n - 1, Math.ceil(cy + rr))
  for (let py = y0; py <= y1; py++)
    for (let px = x0; px <= x1; px++) {
      const dx = px + 0.5 - cx,
        dy = py + 0.5 - cy
      if (dx * dx + dy * dy <= rr * rr) blend(c, py * c.n + px, color, 1)
    }
}

function capsule(c, x1, y1, x2, y2, r, color, scale) {
  const [ax, ay] = mapPoint(c, x1, y1, scale)
  const [bx, by] = mapPoint(c, x2, y2, scale)
  const rr = r * scale * SS
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - rr)),
    x1p = Math.min(c.n - 1, Math.ceil(Math.max(ax, bx) + rr))
  const y0 = Math.max(0, Math.floor(Math.min(ay, by) - rr)),
    y1p = Math.min(c.n - 1, Math.ceil(Math.max(ay, by) + rr))
  const vx = bx - ax,
    vy = by - ay
  const len2 = vx * vx + vy * vy || 1
  for (let py = y0; py <= y1p; py++)
    for (let px = x0; px <= x1p; px++) {
      const dx = px + 0.5 - ax,
        dy = py + 0.5 - ay
      const t = Math.max(0, Math.min(1, (dx * vx + dy * vy) / len2))
      const ex = dx - vx * t,
        ey = dy - vy * t
      if (ex * ex + ey * ey <= rr * rr) blend(c, py * c.n + px, color, 1)
    }
}

function toRgba(c) {
  const out = Buffer.alloc(c.size * c.size * 4)
  const f = SS * SS
  for (let y = 0; y < c.size; y++)
    for (let x = 0; x < c.size; x++) {
      let r = 0,
        g = 0,
        b = 0,
        a = 0
      for (let sy = 0; sy < SS; sy++)
        for (let sx = 0; sx < SS; sx++) {
          const i = ((y * SS + sy) * c.n + (x * SS + sx)) * 4
          r += c.buf[i]
          g += c.buf[i + 1]
          b += c.buf[i + 2]
          a += c.buf[i + 3]
        }
      const o = (y * c.size + x) * 4
      out[o] = Math.round(r / f)
      out[o + 1] = Math.round(g / f)
      out[o + 2] = Math.round(b / f)
      out[o + 3] = Math.round(a / f)
    }
  return out
}

function drawIcon(size, scale) {
  const c = makeCanvas(size)
  // Korallenstock
  capsule(c, 256, 408, 256, 296, 23, CORAL, scale)
  capsule(c, 256, 352, 182, 284, 18, CORAL, scale)
  capsule(c, 256, 332, 330, 266, 18, CORAL, scale)
  capsule(c, 182, 284, 170, 216, 14, CORAL_LIGHT, scale)
  capsule(c, 330, 266, 342, 198, 14, CORAL_LIGHT, scale)
  capsule(c, 256, 296, 250, 222, 16, CORAL_LIGHT, scale)
  capsule(c, 256, 408, 228, 424, 12, CORAL, scale)
  capsule(c, 256, 408, 286, 426, 12, CORAL, scale)
  // Bläschen
  circle(c, 190, 166, 12, TEAL, scale)
  circle(c, 358, 152, 8, TEAL, scale)
  circle(c, 288, 132, 5, TEAL, scale)
  return toRgba(c)
}

const outDir = path.join(process.cwd(), 'public', 'icons')
mkdirSync(outDir, { recursive: true })
const jobs = [
  ['icon-192.png', 192, 1.25],
  ['icon-512.png', 512, 1.25],
  ['maskable-512.png', 512, 0.9],
  ['apple-touch-icon.png', 180, 1.15]
]
for (const [name, size, scale] of jobs) {
  writeFileSync(path.join(outDir, name), encodePng(size, size, drawIcon(size, scale)))
  console.log('geschrieben:', path.join(outDir, name))
}
