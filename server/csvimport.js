// Import für Aqua-Calculator-CSV-Exporte (Semikolon, deutsche Dezimalen,
// Kopfzeile mit Spaltenkürzeln, optionale Einheitenzeile, "-" = leer).

const COLUMN_MAP = {
  'sal': 'sal', 'sal.': 'sal',
  'ph': 'ph',
  'no3': 'no3', 'po4': 'po4', 'p': 'p',
  'ca': 'ca', 'alk': 'kh', 'mg': 'mg', 'k': 'k', 'sr': 'sr', 'i': 'i',
  'b': 'b', 'ba': 'ba', 'br': 'br', 'co': 'co', 'cr': 'cr', 'cu': 'cu',
  'fe': 'fe', 'li': 'li', 'mn': 'mn', 'mo': 'mo', 'ni': 'ni', 'rb': 'rb',
  's': 's', 'se': 'se', 'v': 'v', 'zn': 'zn',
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
        if (text[i + 1] === '"') { field += '"'; i++ } else inQuotes = false
      } else field += c
    } else if (c === '"') {
      inQuotes = true
    } else if (c === sep) {
      row.push(field); field = ''
    } else if (c === '\n') {
      row.push(field); rows.push(row); row = []; field = ''
    } else if (c !== '\r') {
      field += c
    }
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row) }
  return rows
}

function parseGermanNumber(raw) {
  const s = String(raw).trim()
  if (s === '' || s === '-' || s.toLowerCase() === 'null') return null
  const n = Number(s.replace(/\./g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

function parseGermanTimestamp(raw) {
  const m = String(raw).trim().match(/^(\d{2})\.(\d{2})\.(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?/)
  if (!m) return null
  const [, d, mo, y, h = '0', mi = '0', s = '0'] = m
  return new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s))).toISOString()
}

export function parseAquaCalculatorCsv(text) {
  const clean = String(text || '').replace(/^\uFEFF/, '')
  const rows = parseCsv(clean)

  let headerIdx = -1
  for (let i = 0; i < rows.length; i++) {
    const first = (rows[i][0] || '').trim().toLowerCase()
    if (first === 'datum' && rows[i].some((c) => (c || '').trim().toLowerCase() === 'sal.')) { headerIdx = i; break }
  }

  let aquariumLabel = null
  for (const r of rows) {
    if ((r[0] || '').trim() === 'Aquarien-Bezeichnung') {
      aquariumLabel = (r[1] || '').trim().replace(/^\[|\]$/g, '').trim() || null
      break
    }
  }

  if (headerIdx < 0) return { error: 'Keine Aqua-Calculator-Kopfzeile gefunden (erwartet: Datum;…;Sal.;…)' }

  const header = rows[headerIdx].map((c) => (c || '').trim().toLowerCase())
  const colMap = {}
  header.forEach((name, idx) => {
    if (COLUMN_MAP[name]) colMap[idx] = COLUMN_MAP[name]
  })

  const records = []
  const skippedRows = []
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const r = rows[i]
    if ((r[0] || '').trim() === '') continue
    const measured_at = parseGermanTimestamp(r[0])
    if (!measured_at) { skippedRows.push((r[0] || '').trim()); continue }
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
    skippedRows,
  }
}