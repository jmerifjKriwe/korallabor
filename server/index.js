import { readFileSync } from 'node:fs'
import path from 'node:path'
import express from 'express'
import { coefficientsFor, correctedValue, pairSamples, resolveMethod } from './calibration.js'
import { localDay, validDay, validTime } from './clock.js'
import { parseAquaCalculatorCsv } from './csvimport.js'
import { db, PARAMETER_CATALOG, READY2REEF, SALT_GRAMS_PER_LITER_PER_PSU, seed } from './db.js'
import { buildDosingExport } from './dosingExport.js'
import { fetchShareAnalysis, parseLabText } from './labparse.js'
import { resolveDistDir } from './paths.js'
import { publicKey, sendTest, setTopics, subscribe, TOPICS, topicsFor, unsubscribe } from './push.js'
import { mergeComputedRelations } from './relations.js'
import { startReminderScheduler } from './reminders.js'
import { CALIBRATION_DEFAULT, calibrationDefault, setSetting, TODO_DUE_TIME, todoDueTimeDefault } from './settings.js'
import { buildSuggestions } from './suggest.js'
import { completeTodo, daysUntil, effectiveTime, RHYTHMS, todoStatus } from './todos.js'

seed()

const app = express()
app.use(express.json({ limit: '2mb' }))

const PORT = Number(process.env.PORT || 3001)
// Optional: Bind-Adresse. Ohne KORALLABOR_HOST bleibt der Web-/Docker-Betrieb wie bisher (alle Interfaces).
const HOST = process.env.KORALLABOR_HOST || undefined
const todayStr = () => localDay()
const nowIso = () => new Date().toISOString()

function aquariumOr404(id, res) {
  const aq = db
    .prepare(`SELECT a.*, s.brand AS salt_brand, s.name AS salt_name, s.factor AS salt_factor
    FROM aquariums a LEFT JOIN salts s ON s.id = a.salt_id WHERE a.id = ?`)
    .get(id)
  if (!aq) {
    res.status(404).json({ error: 'Aquarium nicht gefunden' })
    return null
  }
  return aq
}

const catalogByKey = () => Object.fromEntries(PARAMETER_CATALOG.map((p) => [p.key, p]))

function catalogMap() {
  const map = {}
  const cat = catalogByKey()
  for (const row of db.prepare('SELECT * FROM parameters').all())
    map[row.key] = { ...row, optimal: cat[row.key]?.optimal ?? null }
  return map
}

function corridorMap(aquariumId) {
  const map = {}
  for (const row of db.prepare('SELECT * FROM aquarium_parameters WHERE aquarium_id = ?').all(aquariumId))
    map[row.parameter_key] = row
  return map
}

function lastByParam(aquariumId) {
  const map = {}
  const rows = db
    .prepare(`
    SELECT m.* FROM measurements m
    JOIN (SELECT parameter_key, MAX(measured_at) AS mx FROM measurements WHERE aquarium_id = ? AND medium = 'tank' GROUP BY parameter_key) t
      ON m.parameter_key = t.parameter_key AND m.measured_at = t.mx
    WHERE m.aquarium_id = ? AND m.medium = 'tank'`)
    .all(aquariumId, aquariumId)
  for (const r of rows) map[r.parameter_key] = r
  return map
}

const shownValue = (row, calibrated) =>
  calibrated && row?.calibrated_value != null ? row.calibrated_value : row?.value
const shownRows = (rows, calibrated) => rows.map((r) => ({ ...r, value: shownValue(r, calibrated) }))
const shownMap = (map, calibrated) =>
  Object.fromEntries(Object.entries(map).map(([k, r]) => [k, { ...r, value: shownValue(r, calibrated) }]))

function linksByProduct() {
  const map = {}
  for (const row of db.prepare('SELECT * FROM dosing_links').all()) {
    if (!map[row.product_id]) map[row.product_id] = []
    map[row.product_id].push(row)
  }
  return map
}

function historyByParam(aquariumId, days = 60) {
  const since = new Date(Date.now() - days * 864e5).toISOString()
  const rows = db
    .prepare(
      "SELECT parameter_key, value, calibrated_value, measured_at FROM measurements WHERE aquarium_id = ? AND medium = 'tank' AND measured_at >= ? ORDER BY measured_at"
    )
    .all(aquariumId, since)
  const map = {}
  for (const r of rows) {
    if (!map[r.parameter_key]) map[r.parameter_key] = []
    map[r.parameter_key].push(r)
  }
  return map
}

function entriesByProduct(days = 60) {
  const since = new Date(Date.now() - days * 864e5).toISOString()
  const rows = db
    .prepare('SELECT product_id, amount_ml, dosed_at FROM dosing_entries WHERE dosed_at >= ? ORDER BY dosed_at')
    .all(since)
  const map = {}
  for (const r of rows) {
    if (!map[r.product_id]) map[r.product_id] = []
    map[r.product_id].push(r)
  }
  return map
}

function suggestionsFor(aquariumId, calibrated = false) {
  const products = db.prepare('SELECT * FROM dosing_products WHERE aquarium_id = ? ORDER BY id').all(aquariumId)
  return buildSuggestions({
    products,
    linksByProduct: linksByProduct(),
    lastByParam: shownMap(lastByParam(aquariumId), calibrated),
    corridorByParam: corridorMap(aquariumId),
    catalogByKey: catalogMap(),
    today: todayStr(),
    historyByParam: Object.fromEntries(
      Object.entries(historyByParam(aquariumId)).map(([k, rows]) => [k, shownRows(rows, calibrated)])
    ),
    entriesByProduct: entriesByProduct()
  })
}

function normalizePause(s) {
  return s && s.length === 10 ? s + 'T23:59:59' : s
}

// Trägt fällige Dosen des Dosierplans automatisch ins Log ein.
// plan_slots verhindert Doppel-Einträge und das Wiederauferstehen gelöschter Einträge.
function materializePlan() {
  const now = new Date()
  const products = db.prepare('SELECT * FROM dosing_products WHERE auto_plan = 1 AND daily_target_ml > 0').all()
  const slotExists = db.prepare('SELECT 1 FROM plan_slots WHERE product_id = ? AND slot = ? LIMIT 1')
  const addSlot = db.prepare('INSERT OR IGNORE INTO plan_slots (product_id, slot) VALUES (?, ?)')
  const addEntry = db.prepare(
    "INSERT INTO dosing_entries (product_id, amount_ml, dosed_at, note) VALUES (?, ?, ?, 'Plan')"
  )
  const dayStart = new Date(now)
  dayStart.setUTCHours(0, 0, 0, 0)
  for (const p of products) {
    const doses = Math.max(1, Number(p.doses_per_day) || 1)
    const perDose = p.daily_target_ml / doses
    const pauseEnd = normalizePause(p.paused_until)
    for (let k = 0; k < doses; k++) {
      const slotMs = dayStart.getTime() + k * (864e5 / doses)
      if (slotMs > now.getTime()) break
      const slot = new Date(slotMs).toISOString()
      if (slotExists.get(p.id, slot)) continue
      addSlot.run(p.id, slot)
      if (pauseEnd && pauseEnd >= slot) continue
      addEntry.run(p.id, perDose, slot)
    }
  }
}

function dosingFor(aquariumId) {
  const products = db.prepare('SELECT * FROM dosing_products WHERE aquarium_id = ? ORDER BY id').all(aquariumId)
  const links = db.prepare('SELECT * FROM dosing_links').all()
  const today = todayStr()
  return products.map((p) => {
    const todaySum = db
      .prepare(
        `SELECT COALESCE(SUM(amount_ml), 0) AS ml FROM dosing_entries WHERE product_id = ? AND substr(dosed_at, 1, 10) = ?`
      )
      .get(p.id, today).ml
    const history = db
      .prepare(
        `SELECT substr(dosed_at, 1, 10) AS day, SUM(amount_ml) AS ml FROM dosing_entries WHERE product_id = ? GROUP BY day ORDER BY day DESC LIMIT 30`
      )
      .all(p.id)
      .reverse()
    const last = db
      .prepare('SELECT amount_ml, dosed_at FROM dosing_entries WHERE product_id = ? ORDER BY dosed_at DESC LIMIT 1')
      .get(p.id)
    const recentEntries = db
      .prepare(
        'SELECT id, amount_ml, dosed_at, note FROM dosing_entries WHERE product_id = ? ORDER BY dosed_at DESC LIMIT 5'
      )
      .all(p.id)
    return {
      ...p,
      links: links.filter((l) => l.product_id === p.id),
      todayMl: todaySum,
      history,
      last: last || null,
      recentEntries,
      perDose: p.daily_target_ml / Math.max(1, p.doses_per_day || 1),
      pausedActive: !!p.paused_until && normalizePause(p.paused_until) >= nowIso()
    }
  })
}

function serializeParameter(row, aq) {
  const cat = catalogByKey()[row.key]
  return {
    ...row,
    optimal: cat?.optimal ?? null,
    acceptable_min: row.acceptable_min ?? cat?.acceptMin ?? null,
    acceptable_max: row.acceptable_max ?? cat?.acceptMax ?? null,
    corridor_min: row.corridor_min ?? cat?.min ?? null,
    corridor_max: row.corridor_max ?? cat?.max ?? null,
    source_url: cat?.url ?? null,
    salt_id: aq?.salt_id ?? null
  }
}

// ---- Aquarien ----
app.get('/api/aquariums', (req, res) => {
  res.json(
    db
      .prepare(
        `SELECT a.*, s.brand AS salt_brand, s.name AS salt_name FROM aquariums a LEFT JOIN salts s ON s.id = a.salt_id ORDER BY a.id`
      )
      .all()
  )
})

app.post('/api/aquariums', (req, res) => {
  const { name, volume_liters, salt_id, reminder_days } = req.body || {}
  if (!name) return res.status(400).json({ error: 'Name fehlt' })
  const r = db
    .prepare('INSERT INTO aquariums (name, volume_liters, salt_id, reminder_days) VALUES (?, ?, ?, ?)')
    .run(name, Number(volume_liters) || 100, salt_id ?? null, Number(reminder_days) || 7)
  const id = Number(r.lastInsertRowid)
  const ins = db.prepare(
    'INSERT OR IGNORE INTO aquarium_parameters (aquarium_id, parameter_key, corridor_min, corridor_max, acceptable_min, acceptable_max) VALUES (?, ?, ?, ?, ?, ?)'
  )
  for (const p of PARAMETER_CATALOG)
    ins.run(id, p.key, p.min ?? null, p.max ?? null, p.acceptMin ?? null, p.acceptMax ?? null)
  res.status(201).json(db.prepare('SELECT * FROM aquariums WHERE id = ?').get(id))
})

app.put('/api/aquariums/:id', (req, res) => {
  const aq = aquariumOr404(req.params.id, res)
  if (!aq) return
  const { name, volume_liters, salt_id, reminder_days } = req.body || {}
  db.prepare('UPDATE aquariums SET name = ?, volume_liters = ?, salt_id = ?, reminder_days = ? WHERE id = ?').run(
    name ?? aq.name,
    volume_liters != null ? Number(volume_liters) : aq.volume_liters,
    salt_id !== undefined ? salt_id : aq.salt_id,
    reminder_days != null ? Number(reminder_days) : aq.reminder_days,
    aq.id
  )
  res.json(db.prepare('SELECT * FROM aquariums WHERE id = ?').get(aq.id))
})

// ---- Parameter & Korridore ----
app.get('/api/aquariums/:id/parameters', (req, res) => {
  const aq = aquariumOr404(req.params.id, res)
  if (!aq) return
  const rows = db
    .prepare(`
    SELECT p.*, ap.corridor_min, ap.corridor_max, ap.acceptable_min, ap.acceptable_max
    FROM parameters p LEFT JOIN aquarium_parameters ap ON ap.parameter_key = p.key AND ap.aquarium_id = ?
    ORDER BY p.sort`)
    .all(aq.id)
  res.json(rows.map((r) => serializeParameter(r, aq)))
})

app.put('/api/aquariums/:id/parameters/:key', (req, res) => {
  const aq = aquariumOr404(req.params.id, res)
  if (!aq) return
  const { corridor_min, corridor_max, acceptable_min, acceptable_max } = req.body || {}
  const cur =
    db
      .prepare('SELECT * FROM aquarium_parameters WHERE aquarium_id = ? AND parameter_key = ?')
      .get(aq.id, req.params.key) || {}
  db.prepare(`INSERT INTO aquarium_parameters (aquarium_id, parameter_key, corridor_min, corridor_max, acceptable_min, acceptable_max) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(aquarium_id, parameter_key) DO UPDATE SET corridor_min = excluded.corridor_min, corridor_max = excluded.corridor_max, acceptable_min = excluded.acceptable_min, acceptable_max = excluded.acceptable_max`).run(
    aq.id,
    req.params.key,
    corridor_min !== undefined ? corridor_min : (cur.corridor_min ?? null),
    corridor_max !== undefined ? corridor_max : (cur.corridor_max ?? null),
    acceptable_min !== undefined ? acceptable_min : (cur.acceptable_min ?? null),
    acceptable_max !== undefined ? acceptable_max : (cur.acceptable_max ?? null)
  )
  res.json(
    db
      .prepare('SELECT * FROM aquarium_parameters WHERE aquarium_id = ? AND parameter_key = ?')
      .get(aq.id, req.params.key)
  )
})

// ---- Messungen ----
app.get('/api/aquariums/:id/measurements', (req, res) => {
  const aq = aquariumOr404(req.params.id, res)
  if (!aq) return
  const { parameter, days, limit, source, medium } = req.query
  const where = ['aquarium_id = ?']
  const args = [aq.id]
  if (parameter) {
    where.push('parameter_key = ?')
    args.push(String(parameter))
  }
  if (source) {
    where.push('source = ?')
    args.push(String(source))
  }
  if (medium) {
    where.push('medium = ?')
    args.push(String(medium))
  }
  if (days) {
    where.push('measured_at >= ?')
    args.push(new Date(Date.now() - Number(days) * 864e5).toISOString())
  }
  let sql = `SELECT * FROM measurements WHERE ${where.join(' AND ')} ORDER BY measured_at DESC`
  if (limit) sql += ' LIMIT ' + Math.max(1, Math.min(1000, Number(limit)))
  res.json(db.prepare(sql).all(...args))
})

app.post('/api/aquariums/:id/measurements', (req, res) => {
  const aq = aquariumOr404(req.params.id, res)
  if (!aq) return
  const { measured_at, note, entries, source, reference, medium } = req.body || {}
  if (!Array.isArray(entries) || entries.length === 0)
    return res.status(400).json({ error: 'Keine Messwerte übergeben' })
  const at = measured_at || nowIso()
  const src = source === 'lab' ? 'lab' : 'manual'
  const med = medium === 'osmosis' ? 'osmosis' : 'tank'
  const ins = db.prepare(
    'INSERT INTO measurements (aquarium_id, parameter_key, value, measured_at, note, source, reference, medium) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  )
  const ids = []
  for (const e of entries) {
    if (e.value == null || e.value === '' || Number.isNaN(Number(e.value))) continue
    const r = ins.run(aq.id, e.parameter_key, Number(e.value), at, note || null, src, reference || null, med)
    ids.push(Number(r.lastInsertRowid))
    applyNewestCalibration(Number(r.lastInsertRowid))
  }
  res.status(201).json({ inserted: ids.length, ids, measured_at: at, source: src })
})

app.delete('/api/measurements/:id', (req, res) => {
  const r = db.prepare('DELETE FROM measurements WHERE id = ?').run(req.params.id)
  res.json({ deleted: r.changes })
})

// ---- Labor-Import ----
app.post('/api/lab/parse', (req, res) => {
  const { text } = req.body || {}
  res.json(parseLabText(text, catalogMap()))
})

app.get('/api/lab/share/:sample', async (req, res) => {
  try {
    res.json(await fetchShareAnalysis(req.params.sample, catalogMap()))
  } catch (e) {
    res.status(404).json({ error: String(e.message || e) })
  }
})

app.post('/api/aquariums/:id/lab-import', async (req, res) => {
  const aq = aquariumOr404(req.params.id, res)
  if (!aq) return
  const { text, sample_number, measured_at: atInput, medium: mediumInput } = req.body || {}
  let medium = mediumInput
  let entries, unknown
  let measured_at = atInput
  if (text && String(text).trim()) {
    ;({ entries, unknown } = parseLabText(text, catalogMap()))
  } else if (sample_number) {
    try {
      const share = await fetchShareAnalysis(sample_number, catalogMap())
      entries = share.entries
      unknown = share.unknown
      if (!measured_at && share.meta.measuredAt) measured_at = share.meta.measuredAt
      if (share.meta.kind === 'osmosis' && medium === undefined) medium = 'osmosis'
    } catch (e) {
      return res.status(404).json({ error: String(e.message || e) })
    }
  } else {
    return res.status(400).json({ error: 'Weder Analyse-Text noch Proben-Nummer übergeben' })
  }
  if (entries.length === 0)
    return res.status(400).json({ error: 'Keine bekannten Messwerte im Text gefunden', unknown })
  const at = measured_at || nowIso()
  const med = medium === 'osmosis' ? 'osmosis' : 'tank'
  const ins = db.prepare(
    `INSERT INTO measurements (aquarium_id, parameter_key, value, measured_at, note, source, reference, medium) VALUES (?, ?, ?, ?, ?, 'lab', ?, ?)`
  )
  const ids = []
  for (const e of entries) {
    const note = e.belowLimit ? 'unter Nachweisgrenze' : null
    ids.push(Number(ins.run(aq.id, e.parameter_key, e.value, at, note, sample_number || null, med).lastInsertRowid))
  }
  // Abweichung zur manuellen Messung desselben Tages - daraus entsteht später die Kalibrierung.
  // Osmose-Analysen und Werte unter der Nachweisgrenze taugen dafür nicht.
  const compare = []
  if (med === 'tank') {
    const dayStart = new Date(at)
    dayStart.setHours(0, 0, 0, 0)
    const dayEnd = new Date(dayStart)
    dayEnd.setDate(dayEnd.getDate() + 1)
    const manuals = db
      .prepare(
        "SELECT id, parameter_key, value, measured_at FROM measurements WHERE aquarium_id = ? AND source = 'manual' AND medium = 'tank' AND measured_at >= ? AND measured_at < ? ORDER BY measured_at"
      )
      .all(aq.id, dayStart.toISOString(), dayEnd.toISOString())
    const atMs = new Date(at).getTime()
    for (const e of entries) {
      if (e.belowLimit) continue
      const candidates = manuals.filter((m) => m.parameter_key === e.parameter_key)
      if (candidates.length === 0) continue
      const best = candidates.reduce((a, b) =>
        Math.abs(new Date(b.measured_at).getTime() - atMs) < Math.abs(new Date(a.measured_at).getTime() - atMs) ? b : a
      )
      compare.push({
        parameter_key: e.parameter_key,
        manual_value: best.value,
        manual_at: best.measured_at,
        lab_value: e.value,
        diff: e.value - best.value
      })
    }
  }
  res.status(201).json({ inserted: ids.length, entries, unknown, compare, measured_at: at, medium: med })
})

// ---- CSV-Import (Aqua Calculator) ----
app.post('/api/aquariums/:id/import/csv', (req, res) => {
  const aq = aquariumOr404(req.params.id, res)
  if (!aq) return
  const { text, dryRun } = req.body || {}
  const parsed = parseAquaCalculatorCsv(text)
  if (parsed.error) return res.status(400).json({ error: parsed.error })

  const perParameter = {}
  for (const r of parsed.records) {
    for (const [key, v] of Object.entries(r.values)) {
      if (!perParameter[key]) perParameter[key] = { count: 0, min: Infinity, max: -Infinity }
      const e = perParameter[key]
      e.count++
      e.min = Math.min(e.min, v)
      e.max = Math.max(e.max, v)
    }
  }
  const dates = parsed.records.map((r) => r.measured_at).sort()
  const summary = {
    aquariumLabel: parsed.aquariumLabel,
    rows: parsed.records.length,
    values: Object.values(perParameter).reduce((n, e) => n + e.count, 0),
    first: dates[0] ?? null,
    last: dates[dates.length - 1] ?? null,
    perParameter,
    mappedColumns: parsed.mappedColumns,
    skippedRows: parsed.skippedRows.length
  }

  if (dryRun) return res.json({ dryRun: true, ...summary, sample: parsed.records.slice(0, 8) })

  const exists = db.prepare(
    'SELECT 1 FROM measurements WHERE aquarium_id = ? AND parameter_key = ? AND measured_at = ? AND value = ? LIMIT 1'
  )
  const ins = db.prepare(
    "INSERT INTO measurements (aquarium_id, parameter_key, value, measured_at, note, source, medium) VALUES (?, ?, ?, ?, 'Aqua Calculator-Import', 'manual', 'tank')"
  )
  let inserted = 0
  let duplicates = 0
  for (const r of parsed.records) {
    for (const [key, v] of Object.entries(r.values)) {
      if (exists.get(aq.id, key, r.measured_at, v)) {
        duplicates++
        continue
      }
      const entry = ins.run(aq.id, key, v, r.measured_at)
      applyNewestCalibration(Number(entry.lastInsertRowid))
      inserted++
    }
  }
  res.json({ dryRun: false, ...summary, inserted, duplicates })
})

// ---- Kalibrierung ----
const DAY_MS = 864e5

// Ein Tag Rand: measured_at liegt in UTC, der Tag zählt lokal.
function calibrationRows(aquariumId, from, to) {
  const start = new Date(new Date(`${from}T00:00:00`).getTime() - DAY_MS).toISOString()
  const end = new Date(new Date(`${to}T00:00:00`).getTime() + 2 * DAY_MS).toISOString()
  return db
    .prepare(
      "SELECT * FROM measurements WHERE aquarium_id = ? AND medium = 'tank' AND measured_at >= ? AND measured_at < ? ORDER BY measured_at"
    )
    .all(aquariumId, start, end)
}

function buildCalibrationPreview(aquariumId, from, to) {
  const rows = calibrationRows(aquariumId, from, to)
  const pairsByKey = pairSamples(rows, { from, to })
  const cat = catalogMap()
  const parameters = []
  let overlaps = 0
  for (const [key, pairs] of Object.entries(pairsByKey)) {
    const { offset, factor, pairsCount } = coefficientsFor(pairs)
    if (pairsCount === 0) continue
    const targets = rows.filter(
      (r) =>
        r.parameter_key === key &&
        r.source === 'manual' &&
        localDay(new Date(r.measured_at)) >= from &&
        localDay(new Date(r.measured_at)) <= to
    )
    overlaps += targets.filter((r) => r.calibration_id != null).length
    const meta = cat[key] || { short: key, label: key, unit: '', sort: 999 }
    const manualValues = targets.map((r) => r.value)
    parameters.push({
      parameter_key: key,
      short: meta.short,
      label: meta.label,
      unit: meta.unit,
      sort: meta.sort ?? 999,
      pairs: pairs.map((p) => ({
        day: p.day,
        manualId: p.manual.id,
        manualValue: p.manual.value,
        manualAt: p.manual.measured_at,
        labValue: p.lab.value,
        labAt: p.lab.measured_at
      })),
      offset,
      factor,
      pairsCount,
      auto_method: resolveMethod({ choice: 'auto', offset, factor, manualValues }),
      targets,
      manualValues
    })
  }
  parameters.sort((a, b) => a.sort - b.sort)
  return { period_from: from, period_to: to, overlaps, parameters }
}

const correctionOf = (method, offset, factor, value) => correctedValue({ method, offset, factor, value }).value

// Mehrzeilige abgeleitete Schreibvorgänge: ganz oder gar nicht.
function inTransaction(fn) {
  db.exec('BEGIN')
  try {
    const out = fn()
    db.exec('COMMIT')
    return out
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

function newestCalibrationFor(aquariumId, parameterKey, day) {
  return db
    .prepare(
      `SELECT c.id, v.method, v.offset_value, v.factor_value FROM calibrations c
       JOIN calibration_values v ON v.calibration_id = c.id
       WHERE c.aquarium_id = ? AND v.parameter_key = ? AND c.period_from <= ? AND c.period_to >= ?
       ORDER BY c.applied_at DESC, c.id DESC LIMIT 1`
    )
    .get(aquariumId, parameterKey, day, day)
}

// Löschen eines Fensters: verbleibende Fenster können die Korrektur wieder
// übernehmen, deshalb wird betroffenen Messzeilen neu zugeordnet statt geleert.
function recomputeCorrection(measurementId) {
  const row = db.prepare('SELECT * FROM measurements WHERE id = ?').get(measurementId)
  const clear = () => {
    db.prepare('UPDATE measurements SET calibrated_value = NULL, calibration_id = NULL WHERE id = ?').run(measurementId)
    return 'cleared'
  }
  if (!row || row.source !== 'manual' || row.medium !== 'tank') return clear()
  const c = newestCalibrationFor(row.aquarium_id, row.parameter_key, localDay(new Date(row.measured_at)))
  if (!c) return clear()
  const value = correctionOf(c.method, c.offset_value, c.factor_value, row.value)
  if (value == null) return clear()
  db.prepare('UPDATE measurements SET calibrated_value = ?, calibration_id = ? WHERE id = ?').run(value, c.id, row.id)
  return 'restored'
}

// Neue manuelle Messungen erben sofort die Korrektur des neuesten Fensters,
// das ihren Tag abdeckt - sonst blieben sie bis zum nächsten Anwenden unkorrigiert.
function applyNewestCalibration(measurementId) {
  const row = db.prepare('SELECT * FROM measurements WHERE id = ?').get(measurementId)
  if (!row || row.source !== 'manual' || row.medium !== 'tank') return
  const c = newestCalibrationFor(row.aquarium_id, row.parameter_key, localDay(new Date(row.measured_at)))
  if (!c) return
  const value = correctionOf(c.method, c.offset_value, c.factor_value, row.value)
  if (value == null) return
  db.prepare('UPDATE measurements SET calibrated_value = ?, calibration_id = ? WHERE id = ?').run(value, c.id, row.id)
}

app.post('/api/aquariums/:id/calibration/preview', (req, res) => {
  const aq = aquariumOr404(req.params.id, res)
  if (!aq) return
  const { period_from, period_to } = req.body || {}
  if (!validDay(period_from) || !validDay(period_to) || period_from > period_to)
    return res.status(400).json({ error: 'Ungültiger Zeitraum (YYYY-MM-DD, von ≤ bis)' })
  const preview = buildCalibrationPreview(aq.id, period_from, period_to)
  res.json({
    period_from: preview.period_from,
    period_to: preview.period_to,
    overlaps: preview.overlaps,
    parameters: preview.parameters.map(({ targets, manualValues, sort, auto_method, ...p }) => ({
      ...p,
      targets_count: targets.length,
      auto_method,
      resolved_method: auto_method
    }))
  })
})

app.post('/api/aquariums/:id/calibrations', (req, res) => {
  const aq = aquariumOr404(req.params.id, res)
  if (!aq) return
  const { period_from, period_to, methods, overwrite } = req.body || {}
  if (!validDay(period_from) || !validDay(period_to) || period_from > period_to)
    return res.status(400).json({ error: 'Ungültiger Zeitraum (YYYY-MM-DD, von ≤ bis)' })
  const preview = buildCalibrationPreview(aq.id, period_from, period_to)
  if (preview.parameters.length === 0) return res.status(400).json({ error: 'Keine gepaarten Tage im Zeitraum' })

  const chosen = preview.parameters
    .map((p) => ({
      ...p,
      method: resolveMethod({
        choice: methods?.[p.parameter_key] ?? 'auto',
        offset: p.offset,
        factor: p.factor,
        manualValues: p.manualValues
      })
    }))
    .filter((p) => p.method !== 'off')
  if (chosen.length === 0) return res.status(400).json({ error: 'Alle Parameter sind ausgeschaltet' })

  const targets = chosen.flatMap((p) => p.targets.map((row) => ({ row, p })))
  const overlaps = targets.filter((t) => t.row.calibration_id != null).length
  if (overlaps > 0 && !overwrite)
    return res
      .status(409)
      .json({ error: `${overlaps} Werte sind bereits korrigiert - Überschreiben bestätigen`, overlaps })

  const result = inTransaction(() => {
    const calId = Number(
      db
        .prepare('INSERT INTO calibrations (aquarium_id, period_from, period_to, applied_at) VALUES (?, ?, ?, ?)')
        .run(aq.id, period_from, period_to, nowIso()).lastInsertRowid
    )
    const insValue = db.prepare(
      'INSERT INTO calibration_values (calibration_id, parameter_key, method, offset_value, factor_value, pairs_count) VALUES (?, ?, ?, ?, ?, ?)'
    )
    for (const p of chosen) insValue.run(calId, p.parameter_key, p.method, p.offset, p.factor, p.pairsCount)
    const update = db.prepare('UPDATE measurements SET calibrated_value = ?, calibration_id = ? WHERE id = ?')
    let corrected = 0
    let overwritten = 0
    let clamped = 0
    for (const { row, p } of targets) {
      if (row.calibration_id != null) overwritten++
      const c = correctedValue({ method: p.method, offset: p.offset, factor: p.factor, value: row.value })
      if (c.clamped) clamped++
      update.run(c.value, calId, row.id)
      corrected++
    }
    return { calId, corrected, overwritten, clamped }
  })
  res.status(201).json({
    calibration: db.prepare('SELECT * FROM calibrations WHERE id = ?').get(result.calId),
    corrected: result.corrected,
    overwritten: result.overwritten,
    clamped: result.clamped,
    parameters: chosen.map((p) => ({
      parameter_key: p.parameter_key,
      method: p.method,
      offset: p.offset,
      factor: p.factor,
      pairs_count: p.pairsCount
    }))
  })
})

app.get('/api/aquariums/:id/calibrations', (req, res) => {
  const aq = aquariumOr404(req.params.id, res)
  if (!aq) return
  const uncorrected = db
    .prepare(
      "SELECT id, parameter_key, measured_at FROM measurements WHERE aquarium_id = ? AND source = 'manual' AND medium = 'tank' AND calibration_id IS NULL"
    )
    .all(aq.id)
  const rows = db
    .prepare('SELECT * FROM calibrations WHERE aquarium_id = ? ORDER BY applied_at DESC, id DESC')
    .all(aq.id)
  const valuesByCal = {}
  for (const v of db
    .prepare(
      `SELECT v.*, p.short, p.label, p.unit FROM calibration_values v
       JOIN parameters p ON p.key = v.parameter_key
       JOIN calibrations c ON c.id = v.calibration_id
       WHERE c.aquarium_id = ? ORDER BY p.sort`
    )
    .all(aq.id)) {
    if (!valuesByCal[v.calibration_id]) valuesByCal[v.calibration_id] = []
    valuesByCal[v.calibration_id].push(v)
  }
  const correctedByCal = Object.fromEntries(
    db
      .prepare(
        `SELECT calibration_id, COUNT(*) AS n FROM measurements
         WHERE calibration_id IN (SELECT id FROM calibrations WHERE aquarium_id = ?) GROUP BY calibration_id`
      )
      .all(aq.id)
      .map((r) => [r.calibration_id, r.n])
  )
  res.json(
    rows.map((c) => {
      const parameters = valuesByCal[c.id] || []
      const keys = new Set(parameters.map((v) => v.parameter_key))
      const missing = uncorrected.filter(
        (r) =>
          keys.has(r.parameter_key) &&
          localDay(new Date(r.measured_at)) >= c.period_from &&
          localDay(new Date(r.measured_at)) <= c.period_to
      ).length
      return { ...c, parameters, corrected: correctedByCal[c.id] || 0, missing }
    })
  )
})

app.delete('/api/calibrations/:id', (req, res) => {
  const cal = db.prepare('SELECT * FROM calibrations WHERE id = ?').get(req.params.id)
  if (!cal) return res.status(404).json({ error: 'Kalibrierung nicht gefunden' })
  const affected = db
    .prepare('SELECT id FROM measurements WHERE calibration_id = ?')
    .all(cal.id)
    .map((r) => r.id)
  const result = inTransaction(() => {
    db.prepare('DELETE FROM calibrations WHERE id = ?').run(cal.id)
    let cleared = 0
    let recomputed = 0
    for (const id of affected) {
      if (recomputeCorrection(id) === 'restored') recomputed++
      else cleared++
    }
    return { cleared, recomputed }
  })
  res.json({ deleted: 1, ...result })
})

app.post('/api/calibrations/:id/reapply', (req, res) => {
  const cal = db.prepare('SELECT * FROM calibrations WHERE id = ?').get(req.params.id)
  if (!cal) return res.status(404).json({ error: 'Kalibrierung nicht gefunden' })
  const values = db.prepare('SELECT * FROM calibration_values WHERE calibration_id = ?').all(cal.id)
  const rowsOf = db.prepare(
    "SELECT * FROM measurements WHERE aquarium_id = ? AND parameter_key = ? AND source = 'manual' AND medium = 'tank' AND calibration_id IS NULL"
  )
  const update = db.prepare('UPDATE measurements SET calibrated_value = ?, calibration_id = ? WHERE id = ?')
  const corrected = inTransaction(() => {
    let n = 0
    for (const v of values) {
      for (const row of rowsOf.all(cal.aquarium_id, v.parameter_key)) {
        const day = localDay(new Date(row.measured_at))
        if (day < cal.period_from || day > cal.period_to) continue
        const value = correctionOf(v.method, v.offset_value, v.factor_value, row.value)
        if (value == null) continue
        update.run(value, cal.id, row.id)
        n++
      }
    }
    return n
  })
  res.json({ corrected })
})

// ---- Dosierung ----
app.get('/api/aquariums/:id/dosing', (req, res) => {
  materializePlan()
  const aq = aquariumOr404(req.params.id, res)
  if (!aq) return
  res.json(dosingFor(aq.id))
})

app.post('/api/dosing/products', (req, res) => {
  const { aquarium_id, name, kind, daily_target_ml, doses_per_day, auto_plan, paused_until, note, links } =
    req.body || {}
  if (!aquarium_id || !name) return res.status(400).json({ error: 'aquarium_id und name sind Pflicht' })
  const r = db
    .prepare(
      'INSERT INTO dosing_products (aquarium_id, name, kind, daily_target_ml, doses_per_day, auto_plan, paused_until, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(
      aquarium_id,
      name,
      kind === 'additional' ? 'additional' : 'linked',
      Number(daily_target_ml) || 0,
      Math.max(1, Number(doses_per_day) || 1),
      auto_plan === 0 || auto_plan === false ? 0 : 1,
      paused_until || null,
      note || null
    )
  const id = Number(r.lastInsertRowid)
  const ins = db.prepare('INSERT INTO dosing_links (product_id, parameter_key, effect_per_ml) VALUES (?, ?, ?)')
  for (const l of links || []) ins.run(id, l.parameter_key, Number(l.effect_per_ml) || 0)
  res.status(201).json(db.prepare('SELECT * FROM dosing_products WHERE id = ?').get(id))
})

app.put('/api/dosing/products/:id', (req, res) => {
  const p = db.prepare('SELECT * FROM dosing_products WHERE id = ?').get(req.params.id)
  if (!p) return res.status(404).json({ error: 'Komponente nicht gefunden' })
  const { name, kind, daily_target_ml, doses_per_day, auto_plan, paused_until, note, links } = req.body || {}
  const nextAuto = auto_plan != null ? (auto_plan ? 1 : 0) : (p.auto_plan ?? 1)
  const nextDoses = doses_per_day != null ? Math.max(1, Number(doses_per_day)) : p.doses_per_day || 1
  db.prepare(
    'UPDATE dosing_products SET name = ?, kind = ?, daily_target_ml = ?, doses_per_day = ?, auto_plan = ?, paused_until = ?, note = ? WHERE id = ?'
  ).run(
    name ?? p.name,
    (kind ?? p.kind) === 'additional' ? 'additional' : 'linked',
    daily_target_ml != null ? Number(daily_target_ml) : p.daily_target_ml,
    nextDoses,
    nextAuto,
    paused_until !== undefined ? paused_until || null : p.paused_until,
    note !== undefined ? note : p.note,
    p.id
  )
  if (nextAuto === 1 && !Number(p.auto_plan)) {
    // Beim Einschalten heute nichts rückwirkend buchen - sonst stünden bereits manuell
    // erfasste Dosen ein zweites Mal als Plan-Eintrag im Log.
    const dayStart = new Date()
    dayStart.setUTCHours(0, 0, 0, 0)
    const mark = db.prepare('INSERT OR IGNORE INTO plan_slots (product_id, slot) VALUES (?, ?)')
    for (let k = 0; k < nextDoses; k++) {
      const slotMs = dayStart.getTime() + k * (864e5 / nextDoses)
      if (slotMs > Date.now()) break
      mark.run(p.id, new Date(slotMs).toISOString())
    }
  }
  if (Array.isArray(links)) {
    db.prepare('DELETE FROM dosing_links WHERE product_id = ?').run(p.id)
    const ins = db.prepare('INSERT INTO dosing_links (product_id, parameter_key, effect_per_ml) VALUES (?, ?, ?)')
    for (const l of links) ins.run(p.id, l.parameter_key, Number(l.effect_per_ml) || 0)
  }
  res.json(db.prepare('SELECT * FROM dosing_products WHERE id = ?').get(p.id))
})

app.delete('/api/dosing/products/:id', (req, res) => {
  const r = db.prepare('DELETE FROM dosing_products WHERE id = ?').run(req.params.id)
  res.json({ deleted: r.changes })
})

app.post('/api/dosing/products/:id/entries', (req, res) => {
  const p = db.prepare('SELECT * FROM dosing_products WHERE id = ?').get(req.params.id)
  if (!p) return res.status(404).json({ error: 'Komponente nicht gefunden' })
  const { amount_ml, dosed_at, note } = req.body || {}
  if (amount_ml == null) return res.status(400).json({ error: 'amount_ml fehlt' })
  // Doppelklick-Schutz: identische Menge innerhalb von 3 Sekunden nicht doppelt speichern
  const cutoff = new Date(Date.now() - 3000).toISOString()
  const recent = db
    .prepare(
      'SELECT * FROM dosing_entries WHERE product_id = ? AND amount_ml = ? AND dosed_at >= ? ORDER BY id DESC LIMIT 1'
    )
    .get(p.id, Number(amount_ml), cutoff)
  if (recent) return res.json({ ...recent, deduplicated: true })
  const r = db
    .prepare('INSERT INTO dosing_entries (product_id, amount_ml, dosed_at, note) VALUES (?, ?, ?, ?)')
    .run(p.id, Number(amount_ml), dosed_at || nowIso(), note || null)
  res.status(201).json(db.prepare('SELECT * FROM dosing_entries WHERE id = ?').get(Number(r.lastInsertRowid)))
})

app.delete('/api/dosing/entries/:id', (req, res) => {
  const r = db.prepare('DELETE FROM dosing_entries WHERE id = ?').run(req.params.id)
  res.json({ deleted: r.changes })
})

// ---- Vorschläge ----
app.get('/api/aquariums/:id/suggestions', (req, res) => {
  materializePlan()
  const aq = aquariumOr404(req.params.id, res)
  if (!aq) return
  res.json(suggestionsFor(aq.id, req.query.calibration === '1'))
})

// Read-only-Export der Dosierwerte als JSON, z. B. für Home Assistant.
app.get('/api/aquariums/:id/dosing.json', (req, res) => {
  const aq = aquariumOr404(req.params.id, res)
  if (!aq) return
  res.json(
    buildDosingExport({
      aquarium: aq,
      products: dosingFor(aq.id),
      suggestions: suggestionsFor(aq.id),
      generatedAt: nowIso()
    })
  )
})

app.post('/api/dosing/products/:id/apply-suggestion', (req, res) => {
  const p = db.prepare('SELECT * FROM dosing_products WHERE id = ?').get(req.params.id)
  if (!p) return res.status(404).json({ error: 'Komponente nicht gefunden' })
  const { daily_target_ml, pauseDays } = req.body || {}
  let pausedUntil = p.paused_until
  if (pauseDays > 0) {
    pausedUntil = new Date(Date.now() + Number(pauseDays) * 864e5).toISOString()
  }
  db.prepare('UPDATE dosing_products SET daily_target_ml = ?, paused_until = ? WHERE id = ?').run(
    daily_target_ml != null ? Number(daily_target_ml) : p.daily_target_ml,
    pausedUntil,
    p.id
  )
  res.json(db.prepare('SELECT * FROM dosing_products WHERE id = ?').get(p.id))
})

// ---- Salze & Wasserwechsel ----
app.get('/api/salts', (req, res) => {
  res.json(db.prepare('SELECT * FROM salts ORDER BY brand, name').all())
})

app.post('/api/salts', (req, res) => {
  const { brand, name, factor, note } = req.body || {}
  if (!brand || !name) return res.status(400).json({ error: 'Marke und Name sind Pflicht' })
  const r = db
    .prepare('INSERT INTO salts (brand, name, factor, note) VALUES (?, ?, ?, ?)')
    .run(brand, name, Number(factor) || SALT_GRAMS_PER_LITER_PER_PSU, note || null)
  res.status(201).json(db.prepare('SELECT * FROM salts WHERE id = ?').get(Number(r.lastInsertRowid)))
})

app.delete('/api/salts/:id', (req, res) => {
  const r = db.prepare('DELETE FROM salts WHERE id = ?').run(req.params.id)
  res.json({ deleted: r.changes })
})

app.get('/api/aquariums/:id/water-changes', (req, res) => {
  const aq = aquariumOr404(req.params.id, res)
  if (!aq) return
  res.json(
    db
      .prepare(
        `SELECT w.*, s.brand AS salt_brand, s.name AS salt_name FROM water_changes w LEFT JOIN salts s ON s.id = w.salt_id WHERE w.aquarium_id = ? ORDER BY w.changed_at DESC`
      )
      .all(aq.id)
  )
})

app.post('/api/aquariums/:id/water-changes', (req, res) => {
  const aq = aquariumOr404(req.params.id, res)
  if (!aq) return
  const { liters, salt_id, salinity_before, salinity_after, note, changed_at } = req.body || {}
  if (liters == null) return res.status(400).json({ error: 'liters fehlt' })
  const r = db
    .prepare(
      'INSERT INTO water_changes (aquarium_id, liters, salt_id, salinity_before, salinity_after, note, changed_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    )
    .run(
      aq.id,
      Number(liters),
      salt_id ?? aq.salt_id ?? null,
      salinity_before ?? null,
      salinity_after ?? null,
      note || null,
      changed_at || nowIso()
    )
  res.status(201).json(db.prepare('SELECT * FROM water_changes WHERE id = ?').get(Number(r.lastInsertRowid)))
})

app.delete('/api/water-changes/:id', (req, res) => {
  const r = db.prepare('DELETE FROM water_changes WHERE id = ?').run(req.params.id)
  res.json({ deleted: r.changes })
})

const CALIBRATION_DEFAULTS = ['original', 'calibrated']

app.get('/api/settings', (_req, res) => {
  res.json({ todo_due_time: todoDueTimeDefault(), calibration_default: calibrationDefault() })
})

app.put('/api/settings', (req, res) => {
  const { todo_due_time, calibration_default } = req.body || {}
  if (todo_due_time != null && !validTime(todo_due_time)) {
    return res.status(400).json({ error: 'Ungültige Uhrzeit (HH:MM)' })
  }
  if (calibration_default != null && !CALIBRATION_DEFAULTS.includes(calibration_default)) {
    return res.status(400).json({ error: 'Ungültige Kalibrierungs-Vorauswahl (original|calibrated)' })
  }
  if (todo_due_time != null) setSetting(TODO_DUE_TIME, todo_due_time)
  if (calibration_default != null) setSetting(CALIBRATION_DEFAULT, calibration_default)
  res.json({ todo_due_time: todoDueTimeDefault(), calibration_default: calibrationDefault() })
})

// ---- Aufgaben ----
function serializeTodo(t, today = todayStr()) {
  return {
    ...t,
    due_time_effective: effectiveTime(t.due_time, todoDueTimeDefault()),
    status: todoStatus(t.next_due_at, today),
    days_until: daysUntil(t.next_due_at, today)
  }
}

app.get('/api/aquariums/:id/todos', (req, res) => {
  const aq = aquariumOr404(req.params.id, res)
  if (!aq) return
  const today = todayStr()
  res.json(
    db
      .prepare('SELECT * FROM todos WHERE aquarium_id = ? ORDER BY next_due_at, COALESCE(due_time, ?), id')
      .all(aq.id, todoDueTimeDefault())
      .map((t) => serializeTodo(t, today))
  )
})

app.post('/api/aquariums/:id/todos', (req, res) => {
  const aq = aquariumOr404(req.params.id, res)
  if (!aq) return
  const { title, note, rhythm, mode, next_due_at, anchor_at, due_time } = req.body || {}
  if (!title) return res.status(400).json({ error: 'Titel fehlt' })
  if (rhythm != null && !RHYTHMS.includes(rhythm)) return res.status(400).json({ error: 'Unbekannter Rhythmus' })
  if (due_time != null && due_time !== '' && !validTime(due_time))
    return res.status(400).json({ error: 'Ungültige Uhrzeit (HH:MM)' })
  const md = mode === 'fixed' ? 'fixed' : 'interval'
  const today = todayStr()
  const anchor = md === 'fixed' ? anchor_at || next_due_at || today : null
  const due = next_due_at || anchor || today
  const time = due_time || null
  const r = db
    .prepare(
      'INSERT INTO todos (aquarium_id, title, note, rhythm, mode, anchor_at, next_due_at, due_time) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(aq.id, title, note || null, rhythm || 'weekly', md, anchor, due, time)
  res.status(201).json(serializeTodo(db.prepare('SELECT * FROM todos WHERE id = ?').get(Number(r.lastInsertRowid))))
})

app.put('/api/todos/:id', (req, res) => {
  const t = db.prepare('SELECT * FROM todos WHERE id = ?').get(req.params.id)
  if (!t) return res.status(404).json({ error: 'Aufgabe nicht gefunden' })
  const { title, note, rhythm, mode, next_due_at, anchor_at, due_time } = req.body || {}
  if (rhythm != null && !RHYTHMS.includes(rhythm)) return res.status(400).json({ error: 'Unbekannter Rhythmus' })
  if (due_time != null && due_time !== '' && !validTime(due_time))
    return res.status(400).json({ error: 'Ungültige Uhrzeit (HH:MM)' })
  const md = mode != null ? (mode === 'fixed' ? 'fixed' : 'interval') : t.mode
  const due = next_due_at ?? t.next_due_at
  const time = due_time === undefined ? t.due_time : due_time || null
  let anchor = anchor_at !== undefined ? anchor_at : t.anchor_at
  if (md === 'fixed' && !anchor) anchor = due
  if (md === 'interval') anchor = null
  db.prepare(
    'UPDATE todos SET title = ?, note = ?, rhythm = ?, mode = ?, anchor_at = ?, next_due_at = ?, due_time = ? WHERE id = ?'
  ).run(title ?? t.title, note !== undefined ? note : t.note, rhythm ?? t.rhythm, md, anchor, due, time, t.id)
  res.json(serializeTodo(db.prepare('SELECT * FROM todos WHERE id = ?').get(t.id)))
})

app.post('/api/todos/:id/complete', (req, res) => {
  const t = db.prepare('SELECT * FROM todos WHERE id = ?').get(req.params.id)
  if (!t) return res.status(404).json({ error: 'Aufgabe nicht gefunden' })
  const today = todayStr()
  const { next_due_at, last_done_at } = completeTodo(t, today)
  db.prepare('UPDATE todos SET next_due_at = ?, last_done_at = ?, done_count = done_count + 1 WHERE id = ?').run(
    next_due_at,
    last_done_at,
    t.id
  )
  res.json(serializeTodo(db.prepare('SELECT * FROM todos WHERE id = ?').get(t.id)))
})

app.delete('/api/todos/:id', (req, res) => {
  const r = db.prepare('DELETE FROM todos WHERE id = ?').run(req.params.id)
  res.json({ deleted: r.changes })
})

// ---- Übersicht ----
function consumptionFor(aquariumId) {
  const rows = db
    .prepare(`SELECT d.name, d.daily_target_ml, d.paused_until, l.parameter_key, l.effect_per_ml
    FROM dosing_products d JOIN dosing_links l ON l.product_id = d.id WHERE d.aquarium_id = ?`)
    .all(aquariumId)
  const today = todayStr()
  const map = {}
  for (const r of rows) {
    const paused = !!r.paused_until && r.paused_until >= today
    if (paused) continue
    if (!map[r.parameter_key]) map[r.parameter_key] = { parameter_key: r.parameter_key, perDay: 0, products: [] }
    const e = map[r.parameter_key]
    e.perDay += r.daily_target_ml * r.effect_per_ml
    e.products.push(r.name)
  }
  const cat = catalogMap()
  return Object.values(map).map((e) => ({
    ...e,
    short: cat[e.parameter_key]?.short ?? e.parameter_key,
    label: cat[e.parameter_key]?.label ?? e.parameter_key,
    unit: cat[e.parameter_key]?.unit ?? ''
  }))
}

app.get('/api/aquariums/:id/overview', (req, res) => {
  materializePlan()
  const aq = aquariumOr404(req.params.id, res)
  if (!aq) return
  const calibrated = req.query.calibration === '1'
  const rows = db
    .prepare(`
    SELECT p.*, ap.corridor_min, ap.corridor_max, ap.acceptable_min, ap.acceptable_max
    FROM parameters p LEFT JOIN aquarium_parameters ap ON ap.parameter_key = p.key AND ap.aquarium_id = ?
    ORDER BY p.sort`)
    .all(aq.id)
  const last = shownMap(lastByParam(aq.id), calibrated)
  const seriesAt =
    db.prepare("SELECT MAX(measured_at) AS at FROM measurements WHERE aquarium_id = ? AND medium = 'tank'").get(aq.id)
      .at ?? null
  const seriesValues = seriesAt
    ? Object.fromEntries(
        db
          .prepare(
            'SELECT parameter_key, value, calibrated_value FROM measurements WHERE aquarium_id = ? AND medium = ? AND measured_at = ?'
          )
          .all(aq.id, 'tank', seriesAt)
          .map((r) => [r.parameter_key, shownValue(r, calibrated)])
      )
    : {}
  const params = mergeComputedRelations(
    rows.map((p) => {
      const spark = db
        .prepare(
          "SELECT value, calibrated_value, measured_at FROM measurements WHERE aquarium_id = ? AND parameter_key = ? AND medium = 'tank' ORDER BY measured_at DESC LIMIT 14"
        )
        .all(aq.id, p.key)
        .reverse()
        .map((r) => ({ ...r, value: shownValue(r, calibrated) }))
      return { ...serializeParameter(p, aq), last: last[p.key] || null, spark }
    }),
    { values: seriesValues, measuredAt: seriesAt, catalog: catalogByKey() }
  )
  const recent = db
    .prepare(
      "SELECT id, parameter_key, value, calibrated_value, calibration_id, measured_at, source, reference, medium FROM measurements WHERE aquarium_id = ? AND medium = 'tank' ORDER BY measured_at DESC LIMIT 10"
    )
    .all(aq.id)
  const lastMeasurementAt = recent[0]?.measured_at ?? null
  const nextDueAt = lastMeasurementAt
    ? new Date(new Date(lastMeasurementAt).getTime() + aq.reminder_days * 864e5).toISOString()
    : null
  res.json({
    aquarium: aq,
    parameters: params,
    dosing: dosingFor(aq.id),
    suggestions: suggestionsFor(aq.id, calibrated),
    recent,
    today: todayStr(),
    consumption: consumptionFor(aq.id),
    reminder: { days: aq.reminder_days, lastMeasurementAt, nextDueAt, due: nextDueAt ? nextDueAt <= nowIso() : true }
  })
})

app.get('/api/parameters', (req, res) => {
  res.json(
    db
      .prepare('SELECT * FROM parameters ORDER BY sort')
      .all()
      .map((r) => ({ ...r, ...catalogByKey()[r.key] }))
  )
})

app.get('/api/ready2reef', (req, res) => {
  res.json({ ...READY2REEF, saltFactor: SALT_GRAMS_PER_LITER_PER_PSU })
})

// ---- Push-Benachrichtigungen ----
app.get('/api/push/config', (req, res) => {
  res.json({ enabled: true, publicKey: publicKey(), topics: TOPICS })
})

app.get('/api/push/topics', (req, res) => {
  const endpoint = String(req.query.endpoint || '')
  if (!endpoint) return res.status(400).json({ error: 'endpoint fehlt' })
  res.json(topicsFor(endpoint))
})

app.post('/api/push/subscribe', (req, res) => {
  const { subscription, topics } = req.body || {}
  try {
    res.status(201).json(subscribe({ endpoint: subscription?.endpoint, keys: subscription?.keys, topics }))
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

app.post('/api/push/unsubscribe', (req, res) => {
  const { endpoint } = req.body || {}
  if (!endpoint) return res.status(400).json({ error: 'endpoint fehlt' })
  res.json(unsubscribe(endpoint))
})

app.put('/api/push/topics', (req, res) => {
  const { endpoint, topics } = req.body || {}
  if (!endpoint) return res.status(400).json({ error: 'endpoint fehlt' })
  try {
    res.json(setTopics(endpoint, topics))
  } catch (err) {
    res.status(404).json({ error: err.message })
  }
})

app.post('/api/push/test', async (req, res) => {
  const { endpoint } = req.body || {}
  try {
    res.json(await sendTest(endpoint || undefined))
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

// Unbekannte API-Routen als JSON beantworten statt mit Express' HTML-Fehlerseite.
app.use('/api', (req, res) => {
  res.status(404).json({ error: `Unbekannte API-Route: ${req.method} ${req.originalUrl}` })
})

// ---- Statisches Frontend (Produktion) ----
if (process.env.NODE_ENV === 'production') {
  const dist = resolveDistDir()
  // index.html einmal beim Start einlesen: Der SPA-Fallback kommt so ohne
  // Dateisystemzugriff pro Anfrage aus (und umgeht send-Fallstricke wie Dot-Pfade).
  const indexHtml = readFileSync(path.join(dist, 'index.html'))
  app.use(express.static(dist))
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api/')) return next()
    res.type('html').send(indexHtml)
  })
}

app.use((err, req, res, next) => {
  console.error(err)
  res.status(500).json({ error: String(err.message || err) })
})

startReminderScheduler()

app.listen(PORT, HOST, () => console.log(`Korallabor-Server läuft auf http://${HOST || 'localhost'}:${PORT}`))
