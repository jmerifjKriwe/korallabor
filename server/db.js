import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import path from 'node:path'

const dataDir = path.join(process.cwd(), 'data')
mkdirSync(dataDir, { recursive: true })

export const db = new DatabaseSync(path.join(dataDir, 'korallabor.db'))
db.exec('PRAGMA journal_mode = WAL')
db.exec('PRAGMA foreign_keys = ON')

db.exec(`
CREATE TABLE IF NOT EXISTS aquariums (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  volume_liters REAL NOT NULL DEFAULT 100,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS parameters (
  key TEXT PRIMARY KEY,
  short TEXT NOT NULL,
  label TEXT NOT NULL,
  unit TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS aquarium_parameters (
  aquarium_id INTEGER NOT NULL REFERENCES aquariums(id) ON DELETE CASCADE,
  parameter_key TEXT NOT NULL REFERENCES parameters(key) ON DELETE CASCADE,
  corridor_min REAL,
  corridor_max REAL,
  PRIMARY KEY (aquarium_id, parameter_key)
);
CREATE TABLE IF NOT EXISTS measurements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  aquarium_id INTEGER NOT NULL REFERENCES aquariums(id) ON DELETE CASCADE,
  parameter_key TEXT NOT NULL REFERENCES parameters(key) ON DELETE CASCADE,
  value REAL NOT NULL,
  measured_at TEXT NOT NULL,
  note TEXT
);
CREATE TABLE IF NOT EXISTS dosing_products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  aquarium_id INTEGER NOT NULL REFERENCES aquariums(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'linked',
  daily_target_ml REAL NOT NULL DEFAULT 0,
  paused_until TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS dosing_links (
  product_id INTEGER NOT NULL REFERENCES dosing_products(id) ON DELETE CASCADE,
  parameter_key TEXT NOT NULL REFERENCES parameters(key) ON DELETE CASCADE,
  effect_per_ml REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (product_id, parameter_key)
);
CREATE TABLE IF NOT EXISTS dosing_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES dosing_products(id) ON DELETE CASCADE,
  amount_ml REAL NOT NULL,
  dosed_at TEXT NOT NULL,
  note TEXT
);
CREATE INDEX IF NOT EXISTS idx_measurements_aqua_param ON measurements(aquarium_id, parameter_key, measured_at);
CREATE INDEX IF NOT EXISTS idx_dosing_entries_product ON dosing_entries(product_id, dosed_at);
`)

export const PARAMETER_CATALOG = [
  { key: 'kh',  short: 'KH',  label: 'Karbonathärte', unit: '°dH',  min: 7.0,  max: 9.0,  sort: 1 },
  { key: 'ca',  short: 'Ca',  label: 'Calcium',       unit: 'mg/l', min: 400,  max: 450,  sort: 2 },
  { key: 'mg',  short: 'Mg',  label: 'Magnesium',     unit: 'mg/l', min: 1250, max: 1400, sort: 3 },
  { key: 'sal', short: 'Sal', label: 'Salinität',     unit: 'psu',  min: 34,   max: 36,   sort: 4 },
  { key: 'no3', short: 'NO₃', label: 'Nitrat',        unit: 'mg/l', min: 2,    max: 10,   sort: 5 },
  { key: 'po4', short: 'PO₄', label: 'Phosphat',      unit: 'mg/l', min: 0.02, max: 0.1,  sort: 6 },
  { key: 'ph',  short: 'pH',  label: 'pH-Wert',       unit: '',     min: 8.0,  max: 8.4,  sort: 7 },
  { key: 'k',   short: 'K',   label: 'Kalium',        unit: 'mg/l', min: 380,  max: 420,  sort: 8 },
  { key: 'sr',  short: 'Sr',  label: 'Strontium',     unit: 'mg/l', min: 7,    max: 9,    sort: 9 },
  { key: 'i',   short: 'I',   label: 'Iod',           unit: 'µg/l', min: 60,   max: 80,   sort: 10 },
]

function ensureCatalog() {
  const upsert = db.prepare(`INSERT INTO parameters (key, short, label, unit, sort) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET short=excluded.short, label=excluded.label, unit=excluded.unit, sort=excluded.sort`)
  for (const p of PARAMETER_CATALOG) upsert.run(p.key, p.short, p.label, p.unit, p.sort)
}

function isoDaysAgo(days, hour = 9) {
  const d = new Date()
  d.setDate(d.getDate() - days)
  d.setHours(hour, 0, 0, 0)
  return d.toISOString()
}

export function seed() {
  ensureCatalog()
  const count = db.prepare('SELECT COUNT(*) AS n FROM aquariums').get().n
  if (count > 0) return

  const aqua = db.prepare('INSERT INTO aquariums (name, volume_liters) VALUES (?, ?)').run('Riff 240 L', 240)
  const aquariumId = Number(aqua.lastInsertRowid)

  const ap = db.prepare('INSERT INTO aquarium_parameters (aquarium_id, parameter_key, corridor_min, corridor_max) VALUES (?, ?, ?, ?)')
  for (const p of PARAMETER_CATALOG) ap.run(aquariumId, p.key, p.min, p.max)

  const m = db.prepare('INSERT INTO measurements (aquarium_id, parameter_key, value, measured_at) VALUES (?, ?, ?, ?)')
  const series = {
    kh:  [8.2, 8.3, 8.5, 8.4, 8.8, 9.0, 9.2, 9.4, 9.6],
    ca:  [415, 420, 418, 425, 422, 420, 419, 421, 420],
    mg:  [1310, 1300, 1295, 1290, 1285, 1280, 1282, 1279, 1280],
    sal: [35.0, 35.1, 35.0, 34.9, 35.0, 35.0, 35.2, 35.0, 35.0],
    no3: [3.2, 3.5, 4.0, 4.4, 4.1, 4.0, 3.8, 4.2, 4.0],
    po4: [0.04, 0.05, 0.05, 0.06, 0.06, 0.07, 0.06, 0.06, 0.06],
    ph:  [8.15, 8.2, 8.18, 8.22, 8.2, 8.25, 8.2, 8.19, 8.2],
  }
  for (const [key, values] of Object.entries(series)) {
    values.forEach((v, idx) => {
      const daysAgo = Math.round(30 - idx * (30 / (values.length - 1)))
      m.run(aquariumId, key, v, isoDaysAgo(daysAgo, 9))
    })
  }

  const prod = db.prepare('INSERT INTO dosing_products (aquarium_id, name, kind, daily_target_ml, paused_until) VALUES (?, ?, ?, ?, ?)')
  const link = db.prepare('INSERT INTO dosing_links (product_id, parameter_key, effect_per_ml) VALUES (?, ?, ?)')
  const p1 = Number(prod.run(aquariumId, 'Ready2Reef 1', 'linked', 12, null).lastInsertRowid)
  const p2 = Number(prod.run(aquariumId, 'Ready2Reef 2', 'linked', 8, null).lastInsertRowid)
  const p3 = Number(prod.run(aquariumId, 'Ready2Reef 3', 'linked', 4, null).lastInsertRowid)
  const p4 = Number(prod.run(aquariumId, 'Elementals Trace', 'additional', 2, null).lastInsertRowid)
  link.run(p1, 'kh', 0.05)
  link.run(p2, 'ca', 2.5)
  link.run(p3, 'mg', 1.2)

  const e = db.prepare('INSERT INTO dosing_entries (product_id, amount_ml, dosed_at) VALUES (?, ?, ?)')
  for (let d = 10; d >= 0; d--) {
    e.run(p1, 12, isoDaysAgo(d, 8))
    e.run(p2, 8, isoDaysAgo(d, 8))
    if (d % 2 === 0) e.run(p3, 4, isoDaysAgo(d, 8))
    e.run(p4, 2, isoDaysAgo(d, 8))
  }
}