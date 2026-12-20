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
  se: ['se', 'selen', 'selenium']
}

const LOOKUP = {}
for (const [key, list] of Object.entries(ALIASES)) for (const a of list) LOOKUP[a] = key

export function parseLabText(text, catalog = {}) {
  const entries = []
  const unknown = []
  const seen = new Set()
  const lines = String(text || '').split(/\r?\n/)
  for (const raw of lines) {
    // Laborzeilen sind kurz; die Kappung hält den Regex unten linear
    // (CodeQL js/polynomial-redos) und schützt vor riesigen Eingaben.
    const line = raw.trim().slice(0, 120)
    if (!line) continue
    // Eindeutig: Namens-Tokens ohne Leerzeichen am Rand, Leerraum nur an einer Stelle.
    const m = line.match(
      /^([A-Za-zÄÖÜäöüß][A-Za-zÄÖÜäöüß0-9°-]*(?: [A-Za-zÄÖÜäöüß0-9°-]+){0,5})\s*[:=]?\s+([<>]?)\s*([-+]?\d+(?:[.,]\d+)?)\s*([a-zA-Zµ°öäüÖÄÜ/]*)/
    )
    if (!m) {
      unknown.push(line)
      continue
    }
    const token = m[1].trim().toLowerCase()
    const key = LOOKUP[token] || LOOKUP[token.split(/[\s-]/)[0]]
    if (!key) {
      unknown.push(line)
      continue
    }
    const cmp = m[2]
    let value = Number(m[3].replace(',', '.'))
    if (!Number.isFinite(value)) {
      unknown.push(line)
      continue
    }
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
// https://lab.faunamarin.de/de/share/analysis/<nr>  (Osmose-Nummern leiten selbst um)
// Becken-Analysen: jede Messwert-Sektion enthält ein Gauge-Script "gauge.set(<wert>)".
// Osmose-Analysen: einfache Tabelle mit Element-Symbol, Name und Wert/Zelle.

const SYMBOL_TO_KEY = {
  Ca: 'ca',
  Mg: 'mg',
  K: 'k',
  Sr: 'sr',
  I: 'i',
  B: 'b',
  Br: 'br',
  F: 'f',
  S: 's',
  P: 'p',
  Ba: 'ba',
  Li: 'li',
  Mo: 'mo',
  Mn: 'mn',
  Fe: 'fe',
  Co: 'co',
  Ni: 'ni',
  Cu: 'cu',
  Zn: 'zn',
  Cr: 'cr',
  V: 'v',
  Rb: 'rb',
  Se: 'se'
}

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
  Sodium: 'na',
  Chloride: 'cl',
  Sulfate: 'so4',
  Totalphosphate: 'po4g',
  Nitrite: 'no2',
  Carbondioxide: 'co2',
  Conductivity: 'cond',
  Density: 'density',
  RealativeDensity: 'rel_density',
  Silicate: 'si',
  MagnesiumCalcium: 'rel_mg_ca',
  CalciumStrontium: 'rel_ca_sr',
  ChlorideSulfate: 'rel_cl_so4',
  BromineFluoride: 'rel_br_f',
  FluorideIodine: 'rel_f_i',
  PO4Nitrate: 'rel_no3_po4',
  PO4Iodine: 'rel_po4_i',
  PO4KH: 'rel_po4_kh',
  MagnesiumSalinity: 'rel_mg_psu',
  CalciumSalinity: 'rel_ca_psu',
  StrontiumSalinity: 'rel_sr_psu',
  PotassiumSalinity: 'rel_k_psu',
  BoronSalinity: 'rel_b_psu',
  ChlorideSalinity: 'rel_cl_psu',
  SulfateSalinity: 'rel_so4_psu',
  FSS: 'fss',
  Ionbalance: 'ionbalance',
  NPOC: 'npoc',
  SAK254: 'sak254',
  TNB: 'tnb'
}

function plainText(html) {
  return String(html)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// Deutsche Zahlen: Tausenderpunkt zählt nur, wenn kein Dezimalkomma da ist.
function germanNumber(raw) {
  let s = String(raw).trim()
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '')
  return Number(s)
}

// Anzeigetext statt Gauge: Der Gauge ist am Skalenende gekappt (z. B. Nitrat/PO4).
function displayedNumber(text) {
  const ion = text.match(/Ionenbilanz:\s*([-+]?[\d.,]+)\s*%/)
  if (ion) return germanNumber(ion[1])
  const m = text.match(/:\s*([-+]?[\d.,]+)\s+[\d.,]+\s*%\s*des Idealwertes/)
  return m ? germanNumber(m[1]) : null
}

function convertUnit(value, lineUnit, paramUnit) {
  const lu = String(lineUnit || '').toLowerCase()
  const pu = String(paramUnit || '').toLowerCase()
  if (lu.startsWith('mg') && pu === 'µg/l') return value * 1000
  if (lu.startsWith('µg') && pu === 'mg/l') return value / 1000
  return value
}

function parseMeta(html) {
  const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
  const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || ''
  const kind = /Osmosewasser/i.test(title) ? 'osmosis' : 'reef_icp'
  const grab = (label) => {
    const m = text.match(new RegExp(label + '\\s*:?\\s*([^\\s]+)'))
    return m ? m[1] : null
  }
  const taken = text.match(/Entnahmedatum:\s*(\d{2})\.(\d{2})\.(\d{4})/)
  const measuredAt = taken
    ? new Date(Number(taken[3]), Number(taken[2]) - 1, Number(taken[1]), 12, 0, 0).toISOString()
    : null
  const vol = grab('Volumen in Litern')
  return {
    kind,
    title: title.replace(/^Fauna Marin Lab\s*-\s*/, '').trim(),
    sampleId: grab('Proben-ID'),
    analysisId: grab('Analysen ID'),
    location: (text.match(/Entnahmestelle:\s*(.+?)\s+(?:Volumen|Entnahmedatum|Probeneingang)/) || [])[1] || null,
    volumeLiters: vol ? Number(vol.replace(',', '.')) : null,
    measuredAt,
    analysisDate: (text.match(/Analysedatum:\s*([\d.]+)/) || [])[1] || null
  }
}

export function parseShareHtml(html, catalog = {}) {
  const meta = parseMeta(html)
  const entries = []
  const unknown = []
  const seen = new Set()

  if (meta.kind === 'osmosis') {
    const rowRe =
      /<td width="20%"><strong>([^<]+)<\/strong><\/td>\s*<td width="33%">\s*([^<]*)<\/td>\s*<td>([\s\S]*?)<\/td>/g
    for (const m of html.matchAll(rowRe)) {
      const symbol = m[1].trim()
      const name = m[2].trim()
      const cell = m[3]
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
      const key = SYMBOL_TO_KEY[symbol]
      const numMatch = cell.match(/(-?\d+(?:[.,]\d+)?)/)
      const value = numMatch ? Number(numMatch[1].replace(',', '.')) : 0
      const belowLimit = !numMatch
      if (key) {
        if (seen.has(key)) continue
        seen.add(key)
        const unit = (cell.match(/[a-zµ]+\/l/i) || [])[0] || ''
        entries.push({ parameter_key: key, value: convertUnit(value, unit, catalog[key]?.unit), belowLimit })
      } else if (numMatch) {
        unknown.push(symbol + ' ' + name + ': ' + cell)
      }
    }
  } else {
    const anchors = [...html.matchAll(/<a class="anchor" name="([^"]+)"><\/a>/g)]
    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i]
      const end = i + 1 < anchors.length ? anchors[i + 1].index : Math.min(html.length, a.index + 8000)
      const chunk = html.slice(a.index, end)
      const plain = plainText(chunk)
      // Platzhalter wie "NPOC Nicht gemessen!" tragen keinen Messwert.
      if (/Nicht gemessen/i.test(plain.slice(0, 120))) continue
      const gauge = chunk.match(/gauge\.set\((-?[\d.]+)\)/)
      const gaugeValue = gauge ? Number(gauge[1]) : null
      // Der Anzeigetext gewinnt: Der Gauge ist am Skalenende gekappt.
      const value = displayedNumber(plain) ?? gaugeValue
      if (value == null || !Number.isFinite(value)) continue
      const belowLimit = /Nicht nachweisbar/i.test(chunk.slice(0, 1200))
      const key = ANCHOR_TO_KEY[a[1]]
      if (key) {
        if (seen.has(key)) continue
        seen.add(key)
        entries.push({ parameter_key: key, value, belowLimit })
      } else {
        unknown.push(`${a[1]}: ${value}`)
      }
    }

    // Nullwerte aus den Übersichts-Charts ergänzen (nicht nachweisbare Elemente haben kein Gauge)
    const labelsById = {}
    for (const m of html.matchAll(/var\s+labels_(\w+)\s*=\s*\[([^\]]*)\]/g)) {
      labelsById[m[1]] = [...m[2].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((x) =>
        x[1].replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
      )
    }
    for (const m of html.matchAll(/var\s+measuredValues_(\w+)\s*=\s*\[([^\]]*)\]/g)) {
      const labels = labelsById[m[1]]
      if (!labels) continue
      const values = m[2]
        .split(',')
        .map((s) => s.trim())
        .map((s) => (s === '' ? null : Number(s)))
      labels.forEach((label, i) => {
        const key = SYMBOL_TO_KEY[label]
        if (!key || seen.has(key)) return
        if (values[i] === 0) {
          seen.add(key)
          entries.push({ parameter_key: key, value: 0, belowLimit: true })
        }
      })
    }
  }

  return { entries, unknown, meta }
}

export async function fetchShareAnalysis(sampleNumber, catalog = {}) {
  const nr = String(sampleNumber).trim()
  if (!/^\d{1,10}$/.test(nr)) throw new Error('Proben-Nummer ist nicht numerisch')
  const url = 'https://lab.faunamarin.de/de/share/analysis/' + nr
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) KorallaborDev', 'Accept-Language': 'de' },
    redirect: 'follow'
  })
  if (!res.ok) throw new Error('Fauna-Marin-Seite antwortete mit HTTP ' + res.status)
  const html = await res.text()
  if (!/share\/analysis|Meerwasser-Analyse|Osmosewasser-Analyse/.test(html))
    throw new Error('Analyse ' + nr + ' nicht gefunden')
  const parsed = parseShareHtml(html, catalog)
  if (parsed.entries.length === 0 && parsed.unknown.length === 0)
    throw new Error('Auf der Seite wurden keine Messwerte gefunden')
  return parsed
}
