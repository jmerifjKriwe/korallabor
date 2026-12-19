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