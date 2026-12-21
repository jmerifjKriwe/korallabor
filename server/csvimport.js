// Import für Aqua-Calculator-CSV-Exporte (Semikolon, deutsche Dezimalen,
// Kopfzeile mit Spaltenkürzeln, optionale Einheitenzeile, "-" = leer).

const COLUMN_MAP = {
  sal: 'sal',
  'sal.': 'sal',
  ph: 'ph',
  'temp.': 'temp',
  'den.': 'density',
  'rel.den.': 'rel_density',
  'cond.': 'cond',
  'redox.': 'redox',
  'evap.': 'evap',
  co2: 'co2',
  gh: 'gh',
  no3: 'no3',
  po4: 'po4',
  p: 'p',
  po4g: 'po4g',
  no2: 'no2',
  nh3: 'nh3',
  nh4: 'nh4',
  si: 'si',
  ca: 'ca',
  alk: 'kh',
  mg: 'mg',
  k: 'k',
  sr: 'sr',
  i: 'i',
  so4: 'so4',
  na: 'na',
  cl: 'cl',
  b: 'b',
  ba: 'ba',
  br: 'br',
  co: 'co',
  cr: 'cr',
  cu: 'cu',
  fe: 'fe',
  li: 'li',
  mn: 'mn',
  mo: 'mo',
  ni: 'ni',
  rb: 'rb',
  s: 's',
  se: 'se',
  v: 'v',
  zn: 'zn',
  ag: 'ag',
  al: 'al',
  as: 'as',
  be: 'be',
  bi: 'bi',
  cd: 'cd',
  hg: 'hg',
  la: 'la',
  pb: 'pb',
  sb: 'sb',
  sc: 'sc',
  sn: 'sn',
  te: 'te',
  ti: 'ti',
  tl: 'tl',
  w: 'w',
  zr: 'zr'
}
function parseCsv(text, sep = ';') {
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else inQuotes = false
      } else field += c
    } else if (c === '"') {
      inQuotes = true
    } else if (c === sep) {
      row.push(field)
      field = ''
    } else if (c === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (c !== '\r') {
      field += c
    }
  }
  if (field !== '' || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows
}

function parseGermanNumber(raw) {
  const s = String(raw).trim()
  if (s === '' || s === '-' || s.toLowerCase() === 'null') return null
  const n = Number(s.replace(/\./g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

function parseGermanTimestamp(raw) {
  const m = String(raw)
    .trim()
    .match(/^(\d{2})\.(\d{2})\.(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?/)
  if (!m) return null
  const [, d, mo, y, h = '0', mi = '0', s = '0'] = m
  return new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s))).toISOString()
}

// Obergrenze deckt sich mit dem JSON-Body-Limit des Servers (2 MB). Der Guard
// begrenzt die Arbeit von parseCsv unabhängig davon, wer den Text schickt.
const MAX_CSV_LENGTH = 2 * 1024 * 1024

export function parseAquaCalculatorCsv(text) {
  const raw = String(text || '')
  if (raw.length > MAX_CSV_LENGTH) return { error: 'CSV zu groß (max. 2 MB)' }
  const clean = raw.replace(/^\uFEFF/, '')
  const rows = parseCsv(clean)

  let headerIdx = -1
  for (let i = 0; i < rows.length; i++) {
    const first = (rows[i][0] || '').trim().toLowerCase()
    if (first === 'datum' && rows[i].some((c) => (c || '').trim().toLowerCase() === 'sal.')) {
      headerIdx = i
      break
    }
  }

  let aquariumLabel = null
  for (const r of rows) {
    if ((r[0] || '').trim() === 'Aquarien-Bezeichnung') {
      aquariumLabel =
        (r[1] || '')
          .trim()
          .replace(/^\[|\]$/g, '')
          .trim() || null
      break
    }
  }

  if (headerIdx < 0) return { error: 'Keine Aqua-Calculator-Kopfzeile gefunden (erwartet: Datum;…;Sal.;…)' }

  const header = rows[headerIdx].map((c) => (c || '').trim().toLowerCase())
  const colMap = {}
  const usedKeys = new Set()
  header.forEach((name, idx) => {
    const key = COLUMN_MAP[name]
    if (!key || usedKeys.has(key)) return // doppelte Spalten (z. B. Si;Si) nur einmal übernehmen
    usedKeys.add(key)
    colMap[idx] = key
  })

  const records = []
  const skippedRows = []
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const r = rows[i]
    if ((r[0] || '').trim() === '') continue
    const measured_at = parseGermanTimestamp(r[0])
    if (!measured_at) {
      skippedRows.push((r[0] || '').trim())
      continue
    }
    const values = {}
    for (const [idxStr, key] of Object.entries(colMap)) {
      const v = parseGermanNumber(r[Number(idxStr)])
      if (v != null) values[key] = v
    }
    if (Object.keys(values).length > 0) records.push({ measured_at, values })
  }

  return {
    aquariumLabel,
    mappedColumns: Object.values(colMap),
    records,
    skippedRows
  }
}
