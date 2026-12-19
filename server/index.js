import express from 'express'
import path from 'node:path'
import { db, seed, PARAMETER_CATALOG } from './db.js'
import { buildSuggestions } from './suggest.js'

seed()

const app = express()
app.use(express.json())

const PORT = Number(process.env.PORT || 3001)
const todayStr = () => new Date().toISOString().slice(0, 10)
const nowIso = () => new Date().toISOString()

function aquariumOr404(id, res) {
  const aq = db.prepare('SELECT * FROM aquariums WHERE id = ?').get(id)
  if (!aq) { res.status(404).json({ error: 'Aquarium nicht gefunden' }); return null }
  return aq
}

function catalogMap() {
  const map = {}
  for (const row of db.prepare('SELECT * FROM parameters').all()) map[row.key] = row
  return map
}

function corridorMap(aquariumId) {
  const map = {}
  for (const row of db.prepare('SELECT * FROM aquarium_parameters WHERE aquarium_id = ?').all(aquariumId)) map[row.parameter_key] = row
  return map
}

function lastByParam(aquariumId) {
  const map = {}
  const rows = db.prepare(`
    SELECT m.* FROM measurements m
    JOIN (SELECT parameter_key, MAX(measured_at) AS mx FROM measurements WHERE aquarium_id = ? GROUP BY parameter_key) t
      ON m.parameter_key = t.parameter_key AND m.measured_at = t.mx
    WHERE m.aquarium_id = ?`).all(aquariumId, aquariumId)
  for (const r of rows) map[r.parameter_key] = r
  return map
}

function linksByProduct() {
  const map = {}
  for (const row of db.prepare('SELECT * FROM dosing_links').all()) {
    ;(map[row.product_id] ||= []).push(row)
  }
  return map
}

function suggestionsFor(aquariumId) {
  const products = db.prepare('SELECT * FROM dosing_products WHERE aquarium_id = ? ORDER BY id').all(aquariumId)
  return buildSuggestions({
    products,
    linksByProduct: linksByProduct(),
    lastByParam: lastByParam(aquariumId),
    corridorByParam: corridorMap(aquariumId),
    catalogByKey: catalogMap(),
    today: todayStr(),
  })
}

function dosingFor(aquariumId) {
  const products = db.prepare('SELECT * FROM dosing_products WHERE aquarium_id = ? ORDER BY id').all(aquariumId)
  const links = db.prepare('SELECT * FROM dosing_links').all()
  const today = todayStr()
  return products.map((p) => {
    const todaySum = db.prepare(`SELECT COALESCE(SUM(amount_ml), 0) AS ml FROM dosing_entries WHERE product_id = ? AND substr(dosed_at, 1, 10) = ?`).get(p.id, today).ml
    const history = db.prepare(`SELECT substr(dosed_at, 1, 10) AS day, SUM(amount_ml) AS ml FROM dosing_entries WHERE product_id = ? GROUP BY day ORDER BY day DESC LIMIT 30`).all(p.id).reverse()
    const last = db.prepare('SELECT amount_ml, dosed_at FROM dosing_entries WHERE product_id = ? ORDER BY dosed_at DESC LIMIT 1').get(p.id)
    return {
      ...p,
      links: links.filter((l) => l.product_id === p.id),
      todayMl: todaySum,
      history,
      last: last || null,
    }
  })
}

// ---- Aquarien ----
app.get('/api/aquariums', (req, res) => {
  res.json(db.prepare('SELECT * FROM aquariums ORDER BY id').all())
})

app.post('/api/aquariums', (req, res) => {
  const { name, volume_liters } = req.body || {}
  if (!name) return res.status(400).json({ error: 'Name fehlt' })
  const r = db.prepare('INSERT INTO aquariums (name, volume_liters) VALUES (?, ?)').run(name, Number(volume_liters) || 100)
  const id = Number(r.lastInsertRowid)
  const ins = db.prepare('INSERT INTO aquarium_parameters (aquarium_id, parameter_key, corridor_min, corridor_max) VALUES (?, ?, ?, ?)')
  for (const p of PARAMETER_CATALOG) ins.run(id, p.key, p.min, p.max)
  res.status(201).json(db.prepare('SELECT * FROM aquariums WHERE id = ?').get(id))
})

app.put('/api/aquariums/:id', (req, res) => {
  const aq = aquariumOr404(req.params.id, res)
  if (!aq) return
  const { name, volume_liters } = req.body || {}
  db.prepare('UPDATE aquariums SET name = ?, volume_liters = ? WHERE id = ?').run(
    name ?? aq.name, volume_liters != null ? Number(volume_liters) : aq.volume_liters, aq.id,
  )
  res.json(db.prepare('SELECT * FROM aquariums WHERE id = ?').get(aq.id))
})

// ---- Parameter & Korridore ----
app.get('/api/aquariums/:id/parameters', (req, res) => {
  const aq = aquariumOr404(req.params.id, res)
  if (!aq) return
  const rows = db.prepare(`
    SELECT p.*, ap.corridor_min, ap.corridor_max
    FROM parameters p LEFT JOIN aquarium_parameters ap ON ap.parameter_key = p.key AND ap.aquarium_id = ?
    ORDER BY p.sort`).all(aq.id)
  res.json(rows)
})

app.put('/api/aquariums/:id/parameters/:key', (req, res) => {
  const aq = aquariumOr404(req.params.id, res)
  if (!aq) return
  const { corridor_min, corridor_max } = req.body || {}
  db.prepare(`INSERT INTO aquarium_parameters (aquarium_id, parameter_key, corridor_min, corridor_max) VALUES (?, ?, ?, ?)
    ON CONFLICT(aquarium_id, parameter_key) DO UPDATE SET corridor_min = excluded.corridor_min, corridor_max = excluded.corridor_max`)
    .run(aq.id, req.params.key, corridor_min ?? null, corridor_max ?? null)
  res.json(db.prepare('SELECT * FROM aquarium_parameters WHERE aquarium_id = ? AND parameter_key = ?').get(aq.id, req.params.key))
})

// ---- Messungen ----
app.get('/api/aquariums/:id/measurements', (req, res) => {
  const aq = aquariumOr404(req.params.id, res)
  if (!aq) return
  const { parameter, days, limit } = req.query
  const where = ['aquarium_id = ?']
  const args = [aq.id]
  if (parameter) { where.push('parameter_key = ?'); args.push(String(parameter)) }
  if (days) { where.push('measured_at >= ?'); args.push(new Date(Date.now() - Number(days) * 864e5).toISOString()) }
  let sql = `SELECT * FROM measurements WHERE ${where.join(' AND ')} ORDER BY measured_at DESC`
  if (limit) sql += ' LIMIT ' + Math.max(1, Math.min(1000, Number(limit)))
  res.json(db.prepare(sql).all(...args))
})

app.post('/api/aquariums/:id/measurements', (req, res) => {
  const aq = aquariumOr404(req.params.id, res)
  if (!aq) return
  const { measured_at, note, entries } = req.body || {}
  if (!Array.isArray(entries) || entries.length === 0) return res.status(400).json({ error: 'Keine Messwerte übergeben' })
  const at = measured_at || nowIso()
  const ins = db.prepare('INSERT INTO measurements (aquarium_id, parameter_key, value, measured_at, note) VALUES (?, ?, ?, ?, ?)')
  const ids = []
  for (const e of entries) {
    if (e.value == null || e.value === '' || Number.isNaN(Number(e.value))) continue
    const r = ins.run(aq.id, e.parameter_key, Number(e.value), at, note || null)
    ids.push(Number(r.lastInsertRowid))
  }
  res.status(201).json({ inserted: ids.length, ids, measured_at: at })
})

app.delete('/api/measurements/:id', (req, res) => {
  const r = db.prepare('DELETE FROM measurements WHERE id = ?').run(req.params.id)
  res.json({ deleted: r.changes })
})

// ---- Dosierung ----
app.get('/api/aquariums/:id/dosing', (req, res) => {
  const aq = aquariumOr404(req.params.id, res)
  if (!aq) return
  res.json(dosingFor(aq.id))
})

app.post('/api/dosing/products', (req, res) => {
  const { aquarium_id, name, kind, daily_target_ml, paused_until, note, links } = req.body || {}
  if (!aquarium_id || !name) return res.status(400).json({ error: 'aquarium_id und name sind Pflicht' })
  const r = db.prepare('INSERT INTO dosing_products (aquarium_id, name, kind, daily_target_ml, paused_until, note) VALUES (?, ?, ?, ?, ?, ?)')
    .run(aquarium_id, name, kind === 'additional' ? 'additional' : 'linked', Number(daily_target_ml) || 0, paused_until || null, note || null)
  const id = Number(r.lastInsertRowid)
  const ins = db.prepare('INSERT INTO dosing_links (product_id, parameter_key, effect_per_ml) VALUES (?, ?, ?)')
  for (const l of links || []) ins.run(id, l.parameter_key, Number(l.effect_per_ml) || 0)
  res.status(201).json(db.prepare('SELECT * FROM dosing_products WHERE id = ?').get(id))
})

app.put('/api/dosing/products/:id', (req, res) => {
  const p = db.prepare('SELECT * FROM dosing_products WHERE id = ?').get(req.params.id)
  if (!p) return res.status(404).json({ error: 'Komponente nicht gefunden' })
  const { name, kind, daily_target_ml, paused_until, note, links } = req.body || {}
  db.prepare('UPDATE dosing_products SET name = ?, kind = ?, daily_target_ml = ?, paused_until = ?, note = ? WHERE id = ?').run(
    name ?? p.name,
    (kind ?? p.kind) === 'additional' ? 'additional' : 'linked',
    daily_target_ml != null ? Number(daily_target_ml) : p.daily_target_ml,
    paused_until !== undefined ? (paused_until || null) : p.paused_until,
    note !== undefined ? note : p.note,
    p.id,
  )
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
  const r = db.prepare('INSERT INTO dosing_entries (product_id, amount_ml, dosed_at, note) VALUES (?, ?, ?, ?)')
    .run(p.id, Number(amount_ml), dosed_at || nowIso(), note || null)
  res.status(201).json(db.prepare('SELECT * FROM dosing_entries WHERE id = ?').get(Number(r.lastInsertRowid)))
})

app.delete('/api/dosing/entries/:id', (req, res) => {
  const r = db.prepare('DELETE FROM dosing_entries WHERE id = ?').run(req.params.id)
  res.json({ deleted: r.changes })
})

// ---- Vorschläge ----
app.get('/api/aquariums/:id/suggestions', (req, res) => {
  const aq = aquariumOr404(req.params.id, res)
  if (!aq) return
  res.json(suggestionsFor(aq.id))
})

app.post('/api/dosing/products/:id/apply-suggestion', (req, res) => {
  const p = db.prepare('SELECT * FROM dosing_products WHERE id = ?').get(req.params.id)
  if (!p) return res.status(404).json({ error: 'Komponente nicht gefunden' })
  const { daily_target_ml, pauseDays } = req.body || {}
  let pausedUntil = p.paused_until
  if (pauseDays > 0) {
    const d = new Date()
    d.setDate(d.getDate() + Number(pauseDays))
    pausedUntil = d.toISOString().slice(0, 10)
  }
  db.prepare('UPDATE dosing_products SET daily_target_ml = ?, paused_until = ? WHERE id = ?').run(
    daily_target_ml != null ? Number(daily_target_ml) : p.daily_target_ml, pausedUntil, p.id,
  )
  res.json(db.prepare('SELECT * FROM dosing_products WHERE id = ?').get(p.id))
})

// ---- Übersicht ----
app.get('/api/aquariums/:id/overview', (req, res) => {
  const aq = aquariumOr404(req.params.id, res)
  if (!aq) return
  const params = db.prepare(`
    SELECT p.*, ap.corridor_min, ap.corridor_max
    FROM parameters p LEFT JOIN aquarium_parameters ap ON ap.parameter_key = p.key AND ap.aquarium_id = ?
    ORDER BY p.sort`).all(aq.id)
  const last = lastByParam(aq.id)
  const withValues = params.map((p) => {
    const spark = db.prepare('SELECT value, measured_at FROM measurements WHERE aquarium_id = ? AND parameter_key = ? ORDER BY measured_at DESC LIMIT 14').all(aq.id, p.key).reverse()
    return { ...p, last: last[p.key] || null, spark }
  })
  const recent = db.prepare('SELECT id, parameter_key, value, measured_at FROM measurements WHERE aquarium_id = ? ORDER BY measured_at DESC LIMIT 10').all(aq.id)
  res.json({
    aquarium: aq,
    parameters: withValues,
    dosing: dosingFor(aq.id),
    suggestions: suggestionsFor(aq.id),
    recent,
    today: todayStr(),
  })
})

app.get('/api/parameters', (req, res) => {
  res.json(db.prepare('SELECT * FROM parameters ORDER BY sort').all())
})

// ---- Statisches Frontend (Produktion) ----
if (process.env.NODE_ENV === 'production') {
  const dist = path.join(process.cwd(), 'dist')
  app.use(express.static(dist))
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api/')) return next()
    res.sendFile(path.join(dist, 'index.html'))
  })
}

app.use((err, req, res, next) => {
  console.error(err)
  res.status(500).json({ error: String(err.message || err) })
})

app.listen(PORT, () => console.log(`Korallabor-Server läuft auf http://localhost:${PORT}`))