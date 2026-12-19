// Parser für Labor-Analysen (z. B. Fauna Marin ICP-Berichte als Text).
// Erkennt Zeilen wie "Ba 12 µg/l", "Calcium: 420 mg/l", "KH 7,5 °dKH",
// ordnet sie dem Parameter-Katalog zu und meldet Unbekanntes zurück.

const ALIASES = {
  kh: ['kh', 'karbonathärte', 'karbonathaerte', 'carbonathärte', 'dkh', 'alkalinität', 'alkalinity'],
  sal: ['sal', 'salinität', 'salinity', 'dichte', 'salzgehalt'],
  ph: ['ph', 'ph-wert', 'phwert'],
  ca: ['ca', 'calcium'],
  mg: ['mg', 'magnesium'],
  k: ['k', 'kalium', 'potassium'],
  sr: ['sr', 'strontium'],
  i: ['i', 'iod', 'jod', 'iodine', 'iodid'],
  b: ['b', 'bor', 'boron'],
  br: ['br', 'brom', 'bromid', 'bromine'],
  f: ['f', 'fluor', 'fluorid', 'fluoride'],
  s: ['s', 'schwefel', 'sulfat', 'sulfur', 'sulphur', 'sulfate'],
  n: ['n', 'stickstoff', 'nitrogen'],
  p: ['p', 'phosphor', 'phosphorus'],
  no3: ['no3', 'nitrat', 'nitrate'],
  po4: ['po4', 'phosphat', 'phosphate'],
  ba: ['ba', 'barium'],
  li: ['li', 'lithium'],
  mo: ['mo', 'molybdän', 'molybdenum'],
  mn: ['mn', 'mangan', 'manganese'],
  fe: ['fe', 'eisen', 'iron'],
  co: ['co', 'kobalt', 'cobalt'],
  ni: ['ni', 'nickel'],
  cu: ['cu', 'kupfer', 'copper'],
  zn: ['zn', 'zink', 'zinc'],
  cr: ['cr', 'chrom', 'chromium'],
  v: ['v', 'vanadium'],
  rb: ['rb', 'rubidium'],
  se: ['se', 'selen', 'selenium'],
}

const LOOKUP = {}
for (const [key, list] of Object.entries(ALIASES)) for (const a of list) LOOKUP[a] = key

export function parseLabText(text, catalog = {}) {
  const entries = []
  const unknown = []
  const seen = new Set()
  const lines = String(text || '').split(/\r?\n/)
  for (const raw of lines) {
    const line = raw.trim()
    if (!line) continue
    const m = line.match(/^([A-Za-zÄÖÜäöüß][A-Za-zÄÖÜäöüß0-9°\- ]{0,30}?)\s*[:=]?\s+([<>]?)\s*([-+]?\d+(?:[.,]\d+)?)\s*([a-zA-Zµ°öäüÖÄÜ\/]*)/)
    if (!m) { unknown.push(line); continue }
    const token = m[1].trim().toLowerCase()
    const key = LOOKUP[token] || LOOKUP[token.split(/[\s-]/)[0]]
    if (!key) { unknown.push(line); continue }
    const cmp = m[2]
    let value = Number(m[3].replace(',', '.'))
    if (!Number.isFinite(value)) { unknown.push(line); continue }
    const lineUnit = (m[4] || '').toLowerCase()
    const paramUnit = String(catalog[key]?.unit || '').toLowerCase()
    if (lineUnit.startsWith('mg') && paramUnit === 'µg/l') value = value * 1000
    if (lineUnit.startsWith('µg') && paramUnit === 'mg/l') value = value / 1000
    if (seen.has(key)) continue
    seen.add(key)
    entries.push({ parameter_key: key, value, belowLimit: cmp === '<' })
  }
  return { entries, unknown }
}

// ---- Import über die öffentliche Share-Seite ----
// https://lab.faunamarin.de/de/share/analysis/<nr> rendert jede Messwert-Sektion
// mit einem Gauge-Script "gauge.set(<wert>)". Anker-Namen ordnen wir dem Katalog zu.

const ANCHOR_TO_KEY = {
  Salinity: 'sal',
  pH: 'ph',
  Carbonatehardness: 'kh',
  Sulfur: 's',
  Potassium: 'k',
  Boron: 'b',
  Magnesium: 'mg',
  Calcium: 'ca',
  Strontium: 'sr',
  Bromine: 'br',
  Fluoride: 'f',
  Iodine: 'i',
  Nitrate: 'no3',
  Phosphor: 'p',
  OrthoPhosphat: 'po4',
  Zinc: 'zn',
  Vanadium: 'v',
  Copper: 'cu',
  Nickel: 'ni',
  Molybdenum: 'mo',
  Barium: 'ba',
  Cobalt: 'co',
  Chromium: 'cr',
  Iron: 'fe',
  Lithium: 'li',
  Manganese: 'mn',
  Selenium: 'se',
  Rubidium: 'rb',
}

function parseShareHtml(html) {
  const anchors = [...html.matchAll(/<a class="anchor" name="([^"]+)"><\/a>/g)]
  const entries = []
  const unknown = []
  const seen = new Set()
  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i]
    const end = i + 1 < anchors.length ? anchors[i + 1].index : Math.min(html.length, a.index + 8000)
    const chunk = html.slice(a.index, end)
    const g = chunk.match(/gauge\.set\((-?[\d.]+)\)/)
    if (!g) continue
    const value = Number(g[1])
    if (!Number.isFinite(value)) continue
    const belowLimit = /Nicht nachweisbar/i.test(chunk.slice(0, 1200))
    const key = ANCHOR_TO_KEY[a[1]]
    if (key) {
      if (seen.has(key)) continue
      seen.add(key)
      entries.push({ parameter_key: key, value, belowLimit })
    } else {
      unknown.push(a[1] + ': ' + value)
    }
  }

  const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
  const grab = (label) => {
    const m = text.match(new RegExp(label + '\\s*:?\\s*([^\\s]+)'))
    return m ? m[1] : null
  }
  const taken = text.match(/Entnahmedatum:\s*(\d{2})\.(\d{2})\.(\d{4})/)
  const measuredAt = taken ? new Date(Number(taken[3]), Number(taken[2]) - 1, Number(taken[1]), 12, 0, 0).toISOString() : null
  const vol = grab('Volumen in Litern')

  return {
    entries,
    unknown,
    meta: {
      sampleId: grab('Proben-ID'),
      analysisId: grab('Analysen ID'),
      location: (text.match(/Entnahmestelle:\s*(.+?)\s+(?:Volumen|Entnahmedatum|Probeneingang)/) || [])[1] || null,
      volumeLiters: vol ? Number(vol.replace(',', '.')) : null,
      measuredAt,
      analysisDate: (text.match(/Analysedatum:\s*([\d.]+)/) || [])[1] || null,
    },
  }
}

export async function fetchShareAnalysis(sampleNumber) {
  const nr = String(sampleNumber).trim()
  if (!/^\d{1,10}$/.test(nr)) throw new Error('Proben-Nummer ist nicht numerisch')
  const url = 'https://lab.faunamarin.de/de/share/analysis/' + nr
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) KorallaborDev', 'Accept-Language': 'de' },
    redirect: 'follow',
  })
  if (!res.ok) throw new Error('Fauna-Marin-Seite antwortete mit HTTP ' + res.status)
  const html = await res.text()
  if (!/share\/analysis|Meerwasser-Analyse/.test(html)) throw new Error('Analyse ' + nr + ' nicht gefunden')
  const parsed = parseShareHtml(html)
  if (parsed.entries.length === 0 && parsed.unknown.length === 0) throw new Error('Auf der Seite wurden keine Messwerte gefunden')
  return parsed
}
