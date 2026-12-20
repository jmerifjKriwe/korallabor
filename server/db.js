import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { dataDir } from './paths.js'
import { RELATION_PARAMETERS } from './relations.js'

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
CREATE TABLE IF NOT EXISTS salts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  brand TEXT NOT NULL,
  name TEXT NOT NULL,
  factor REAL NOT NULL DEFAULT 1.1142857142857,
  note TEXT
);
CREATE TABLE IF NOT EXISTS water_changes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  aquarium_id INTEGER NOT NULL REFERENCES aquariums(id) ON DELETE CASCADE,
  liters REAL NOT NULL,
  salt_id INTEGER,
  salinity_before REAL,
  salinity_after REAL,
  note TEXT,
  changed_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS todos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  aquarium_id INTEGER NOT NULL REFERENCES aquariums(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  note TEXT,
  rhythm TEXT NOT NULL DEFAULT 'weekly',
  mode TEXT NOT NULL DEFAULT 'interval',
  anchor_at TEXT,
  next_due_at TEXT NOT NULL,
  last_done_at TEXT,
  done_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_measurements_aqua_param ON measurements(aquarium_id, parameter_key, measured_at);
CREATE INDEX IF NOT EXISTS idx_dosing_entries_product ON dosing_entries(product_id, dosed_at);
CREATE INDEX IF NOT EXISTS idx_todos_aqua_due ON todos(aquarium_id, next_due_at);
`)

function addColumn(table, col, def) {
  try {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`)
  } catch (e) {
    if (!/duplicate column/i.test(String(e))) throw e
  }
}
addColumn('aquarium_parameters', 'acceptable_min', 'REAL')
addColumn('aquarium_parameters', 'acceptable_max', 'REAL')
addColumn('measurements', 'source', "TEXT NOT NULL DEFAULT 'manual'")
addColumn('measurements', 'medium', "TEXT NOT NULL DEFAULT 'tank'")
addColumn('measurements', 'reference', 'TEXT')
addColumn('aquariums', 'salt_id', 'INTEGER')
addColumn('aquariums', 'reminder_days', 'INTEGER NOT NULL DEFAULT 7')
addColumn('parameters', 'group_name', "TEXT NOT NULL DEFAULT 'basis'")
addColumn('dosing_products', 'doses_per_day', 'INTEGER NOT NULL DEFAULT 1')
addColumn('dosing_products', 'auto_plan', 'INTEGER NOT NULL DEFAULT 1')
addColumn('todos', 'due_time', 'TEXT')
addColumn('measurements', 'calibrated_value', 'REAL')
addColumn('measurements', 'calibration_id', 'INTEGER')
db.exec(`CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
)`)
db.exec(`CREATE TABLE IF NOT EXISTS plan_slots (
  product_id INTEGER NOT NULL REFERENCES dosing_products(id) ON DELETE CASCADE,
  slot TEXT NOT NULL,
  PRIMARY KEY (product_id, slot)
)`)
db.exec(`
CREATE TABLE IF NOT EXISTS calibrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  aquarium_id INTEGER NOT NULL REFERENCES aquariums(id) ON DELETE CASCADE,
  period_from TEXT NOT NULL,
  period_to TEXT NOT NULL,
  applied_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS calibration_values (
  calibration_id INTEGER NOT NULL REFERENCES calibrations(id) ON DELETE CASCADE,
  parameter_key TEXT NOT NULL REFERENCES parameters(key) ON DELETE CASCADE,
  method TEXT NOT NULL,
  offset_value REAL,
  factor_value REAL,
  pairs_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (calibration_id, parameter_key)
);
CREATE INDEX IF NOT EXISTS idx_measurements_calibration ON measurements(calibration_id);
`)

// Faustwerte aus dem Fauna-Marin-Rechner (lab.faunamarin.de):
// Ready2Reef: 5 ml je 100 l heben KH um 0,28 °dKH und Ca um 2 mg/l;
// Maximaldosis 0,25 ml je Liter und Tag; Salzfaktor 1,114 g je Liter und psu.
export const READY2REEF = {
  khPer5mlPer100l: 0.28,
  caPer5mlPer100l: 2,
  maxMlPerLiter: 0.25,
  startMlPerLiter: 0.05
}
export const SALT_GRAMS_PER_LITER_PER_PSU = 1.1142857142857

export const PARAMETER_CATALOG = [
  // Basis
  {
    key: 'kh',
    short: 'KH',
    label: 'Karbonathärte',
    unit: '°dKH',
    sort: 1,
    group: 'basis',
    min: 6.5,
    max: 8.5,
    acceptMin: 5.85,
    acceptMax: 9.35,
    optimal: 7.5
  },
  {
    key: 'sal',
    short: 'Sal',
    label: 'Salinität',
    unit: 'psu',
    sort: 2,
    group: 'basis',
    min: 34,
    max: 36,
    acceptMin: 33,
    acceptMax: 37,
    optimal: 35
  },
  {
    key: 'ph',
    short: 'pH',
    label: 'pH-Wert',
    unit: '',
    sort: 3,
    group: 'basis',
    min: 7.9,
    max: 8.4,
    acceptMin: 7.7,
    acceptMax: 8.6,
    optimal: 8.2
  },
  {
    key: 'temp',
    short: 'Temp',
    label: 'Temperatur',
    unit: '°C',
    sort: 4,
    group: 'basis',
    min: 24,
    max: 26,
    acceptMin: 23,
    acceptMax: 27,
    optimal: 25
  },

  // Physikalische Werte
  {
    key: 'density',
    short: 'ρ',
    label: 'Dichte',
    unit: 'g/cm³',
    sort: 10,
    group: 'physik',
    min: 1.023,
    max: 1.025,
    acceptMin: 1.0215,
    acceptMax: 1.0265,
    optimal: 1.024
  },
  {
    key: 'rel_density',
    short: 'ρrel',
    label: 'Relative Dichte',
    unit: '',
    sort: 11,
    group: 'physik',
    min: 1.023,
    max: 1.025,
    acceptMin: 1.0215,
    acceptMax: 1.0265,
    optimal: 1.024
  },
  {
    key: 'cond',
    short: 'LF',
    label: 'Leitfähigkeit',
    unit: 'mS/cm',
    sort: 12,
    group: 'physik',
    min: 51.5,
    max: 54.5,
    acceptMin: 48.6,
    acceptMax: 57.2,
    optimal: 53
  },
  {
    key: 'redox',
    short: 'Redox',
    label: 'Redoxpotential',
    unit: 'mV',
    sort: 13,
    group: 'physik',
    min: 350,
    max: 450,
    acceptMin: 250,
    acceptMax: 500,
    optimal: 400
  },
  { key: 'co2', short: 'CO₂', label: 'Kohlendioxid', unit: 'mg/l', sort: 14, group: 'physik' },
  { key: 'gh', short: 'GH', label: 'Gesamthärte', unit: 'mmol/l', sort: 15, group: 'physik' },
  { key: 'evap', short: 'Evap', label: 'Verdunstung', unit: 'l', sort: 16, group: 'physik' },

  // Makroelemente & Halogene
  {
    key: 'ca',
    short: 'Ca',
    label: 'Calcium',
    unit: 'mg/l',
    sort: 20,
    group: 'makro',
    min: 400,
    max: 450,
    acceptMin: 360,
    acceptMax: 495,
    optimal: 425
  },
  {
    key: 'mg',
    short: 'Mg',
    label: 'Magnesium',
    unit: 'mg/l',
    sort: 21,
    group: 'makro',
    min: 1200,
    max: 1450,
    acceptMin: 1080,
    acceptMax: 1595,
    optimal: 1325
  },
  {
    key: 'k',
    short: 'K',
    label: 'Kalium',
    unit: 'mg/l',
    sort: 22,
    group: 'makro',
    min: 380,
    max: 420,
    acceptMin: 342,
    acceptMax: 462,
    optimal: 400
  },
  {
    key: 'sr',
    short: 'Sr',
    label: 'Strontium',
    unit: 'mg/l',
    sort: 23,
    group: 'makro',
    min: 6.5,
    max: 8,
    acceptMin: 2,
    acceptMax: 10,
    optimal: 7.25
  },
  {
    key: 'i',
    short: 'I',
    label: 'Iod',
    unit: 'mg/l',
    sort: 24,
    group: 'makro',
    min: 0.055,
    max: 0.08,
    acceptMin: 0.0495,
    acceptMax: 0.088,
    optimal: 0.0675
  },
  {
    key: 'b',
    short: 'B',
    label: 'Bor',
    unit: 'mg/l',
    sort: 25,
    group: 'makro',
    min: 3.8,
    max: 5.5,
    acceptMin: 3.42,
    acceptMax: 6.05,
    optimal: 4.46
  },
  {
    key: 'br',
    short: 'Br',
    label: 'Brom',
    unit: 'mg/l',
    sort: 26,
    group: 'makro',
    min: 55,
    max: 75,
    acceptMin: 49.5,
    acceptMax: 82.5,
    optimal: 65
  },
  {
    key: 'f',
    short: 'F',
    label: 'Fluorid',
    unit: 'mg/l',
    sort: 27,
    group: 'makro',
    min: 0.9,
    max: 1.6,
    acceptMin: 0.81,
    acceptMax: 1.76,
    optimal: 1.25
  },
  {
    key: 's',
    short: 'S',
    label: 'Schwefel (Sulfat)',
    unit: 'mg/l',
    sort: 28,
    group: 'makro',
    min: 850,
    max: 950,
    acceptMin: 765,
    acceptMax: 1045,
    optimal: 900
  },
  { key: 'na', short: 'Na', label: 'Natrium', unit: 'mg/l', sort: 29, group: 'makro' },
  { key: 'cl', short: 'Cl', label: 'Chlorid', unit: 'mg/l', sort: 30, group: 'makro' },
  { key: 'so4', short: 'SO₄', label: 'Sulfat', unit: 'mg/l', sort: 31, group: 'makro' },

  // Nährstoffe
  {
    key: 'n',
    short: 'N',
    label: 'Stickstoff gesamt',
    unit: 'mg/l',
    sort: 40,
    group: 'naehr',
    min: 1,
    max: 10,
    acceptMin: 0.9,
    acceptMax: 11,
    optimal: 5.5
  },
  {
    key: 'p',
    short: 'P',
    label: 'Phosphor gesamt',
    unit: 'mg/l',
    sort: 41,
    group: 'naehr',
    min: 0.006,
    max: 0.06,
    acceptMin: 0,
    acceptMax: 0.066,
    optimal: 0.033
  },
  {
    key: 'no3',
    short: 'NO₃',
    label: 'Nitrat',
    unit: 'mg/l',
    sort: 42,
    group: 'naehr',
    min: 2,
    max: 10,
    acceptMin: 0.5,
    acceptMax: 20,
    optimal: 5
  },
  {
    key: 'po4',
    short: 'PO₄',
    label: 'Phosphat',
    unit: 'mg/l',
    sort: 43,
    group: 'naehr',
    min: 0.02,
    max: 0.1,
    acceptMin: 0,
    acceptMax: 0.2,
    optimal: 0.05
  },
  { key: 'po4g', short: 'PO₄g', label: 'Gesamtphosphat (PO₄)', unit: 'mg/l', sort: 44, group: 'naehr' },
  { key: 'no2', short: 'NO₂', label: 'Nitrit', unit: 'mg/l', sort: 45, group: 'naehr' },
  { key: 'nh3', short: 'NH₃', label: 'Ammoniak', unit: 'mg/l', sort: 46, group: 'naehr' },
  { key: 'nh4', short: 'NH₄', label: 'Ammonium', unit: 'mg/l', sort: 47, group: 'naehr' },
  { key: 'si', short: 'Si', label: 'Silizium/Silikat', unit: 'mg/l', sort: 48, group: 'naehr' },

  // Spurenelemente
  {
    key: 'ba',
    short: 'Ba',
    label: 'Barium',
    unit: 'µg/l',
    sort: 60,
    group: 'spuren',
    min: 5,
    max: 50,
    acceptMin: 4,
    acceptMax: 55,
    optimal: 10
  },
  {
    key: 'li',
    short: 'Li',
    label: 'Lithium',
    unit: 'µg/l',
    sort: 61,
    group: 'spuren',
    min: 180,
    max: 350,
    acceptMin: 162,
    acceptMax: 385,
    optimal: 265
  },
  {
    key: 'mo',
    short: 'Mo',
    label: 'Molybdän',
    unit: 'µg/l',
    sort: 62,
    group: 'spuren',
    min: 10,
    max: 20,
    acceptMin: 9,
    acceptMax: 22,
    optimal: 15
  },
  {
    key: 'mn',
    short: 'Mn',
    label: 'Mangan',
    unit: 'µg/l',
    sort: 63,
    group: 'spuren',
    min: 0.1,
    max: 0.25,
    acceptMin: 0.09,
    acceptMax: 0.275,
    optimal: 0.175
  },
  {
    key: 'fe',
    short: 'Fe',
    label: 'Eisen',
    unit: 'µg/l',
    sort: 64,
    group: 'spuren',
    min: 0.05,
    max: 2.5,
    acceptMin: 0.045,
    acceptMax: 2.55,
    optimal: 1.275
  },
  {
    key: 'co',
    short: 'Co',
    label: 'Kobalt',
    unit: 'µg/l',
    sort: 65,
    group: 'spuren',
    min: 0.02,
    max: 1.9,
    acceptMin: 0.018,
    acceptMax: 2.09,
    optimal: 0.96
  },
  {
    key: 'ni',
    short: 'Ni',
    label: 'Nickel',
    unit: 'µg/l',
    sort: 66,
    group: 'spuren',
    min: 3,
    max: 6,
    acceptMin: 2.7,
    acceptMax: 6.6,
    optimal: 4.5
  },
  {
    key: 'cu',
    short: 'Cu',
    label: 'Kupfer',
    unit: 'µg/l',
    sort: 67,
    group: 'spuren',
    min: 2,
    max: 6,
    acceptMin: 1.8,
    acceptMax: 6.6,
    optimal: 4
  },
  {
    key: 'zn',
    short: 'Zn',
    label: 'Zink',
    unit: 'µg/l',
    sort: 68,
    group: 'spuren',
    min: 3,
    max: 8,
    acceptMin: 2.7,
    acceptMax: 8.8,
    optimal: 5.5
  },
  {
    key: 'cr',
    short: 'Cr',
    label: 'Chrom',
    unit: 'µg/l',
    sort: 69,
    group: 'spuren',
    min: 0.05,
    max: 2.3,
    acceptMin: 0.045,
    acceptMax: 2.53,
    optimal: 1.175
  },
  {
    key: 'v',
    short: 'V',
    label: 'Vanadium',
    unit: 'µg/l',
    sort: 70,
    group: 'spuren',
    min: 2,
    max: 10,
    acceptMin: 1.8,
    acceptMax: 11,
    optimal: 6
  },
  {
    key: 'rb',
    short: 'Rb',
    label: 'Rubidium',
    unit: 'µg/l',
    sort: 71,
    group: 'spuren',
    min: 70,
    max: 130,
    acceptMin: 60,
    acceptMax: 140,
    optimal: 100
  },
  {
    key: 'se',
    short: 'Se',
    label: 'Selen',
    unit: 'µg/l',
    sort: 72,
    group: 'spuren',
    min: 0.9,
    max: 5.5,
    acceptMin: 0.81,
    acceptMax: 6.05,
    optimal: 3.2
  },

  // Sonstige & Schadstoffe (nur erfassen, keine Vorgabe)
  { key: 'ag', short: 'Ag', label: 'Silber', unit: 'µg/l', sort: 80, group: 'sonstige' },
  { key: 'al', short: 'Al', label: 'Aluminium', unit: 'µg/l', sort: 81, group: 'sonstige' },
  { key: 'as', short: 'As', label: 'Arsen', unit: 'µg/l', sort: 82, group: 'sonstige' },
  { key: 'be', short: 'Be', label: 'Beryllium', unit: 'µg/l', sort: 83, group: 'sonstige' },
  { key: 'bi', short: 'Bi', label: 'Bismut', unit: 'µg/l', sort: 84, group: 'sonstige' },
  { key: 'cd', short: 'Cd', label: 'Cadmium', unit: 'µg/l', sort: 85, group: 'sonstige' },
  { key: 'hg', short: 'Hg', label: 'Quecksilber', unit: 'µg/l', sort: 86, group: 'sonstige' },
  { key: 'la', short: 'La', label: 'Lanthan', unit: 'µg/l', sort: 87, group: 'sonstige' },
  { key: 'pb', short: 'Pb', label: 'Blei', unit: 'µg/l', sort: 88, group: 'sonstige' },
  { key: 'sb', short: 'Sb', label: 'Antimon', unit: 'µg/l', sort: 89, group: 'sonstige' },
  { key: 'sc', short: 'Sc', label: 'Scandium', unit: 'µg/l', sort: 90, group: 'sonstige' },
  { key: 'sn', short: 'Sn', label: 'Zinn', unit: 'µg/l', sort: 91, group: 'sonstige' },
  { key: 'te', short: 'Te', label: 'Tellur', unit: 'µg/l', sort: 92, group: 'sonstige' },
  { key: 'ti', short: 'Ti', label: 'Titan', unit: 'µg/l', sort: 93, group: 'sonstige' },
  { key: 'tl', short: 'Tl', label: 'Thallium', unit: 'µg/l', sort: 94, group: 'sonstige' },
  { key: 'w', short: 'W', label: 'Wolfram', unit: 'µg/l', sort: 95, group: 'sonstige' },
  { key: 'zr', short: 'Zr', label: 'Zirkonium', unit: 'µg/l', sort: 96, group: 'sonstige' },

  ...RELATION_PARAMETERS,

  // Upgrades (nur Labor)
  { key: 'npoc', short: 'NPOC', label: 'NPOC', unit: 'mg/l', sort: 140, group: 'upgrade' },
  { key: 'sak254', short: 'SAK254', label: 'SAK 254', unit: '1/m', sort: 141, group: 'upgrade' },
  { key: 'tnb', short: 'TNb', label: 'Gesamtstickstoff gebunden', unit: 'mg/l', sort: 142, group: 'upgrade' }
]

function upsertCatalog() {
  const upsert =
    db.prepare(`INSERT INTO parameters (key, short, label, unit, sort, group_name) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET short=excluded.short, label=excluded.label, unit=excluded.unit, sort=excluded.sort, group_name=excluded.group_name`)
  for (const p of PARAMETER_CATALOG) upsert.run(p.key, p.short, p.label, p.unit, p.sort, p.group)
}

function ensureAquariumParameterDefaults() {
  const ins = db.prepare(
    `INSERT OR IGNORE INTO aquarium_parameters (aquarium_id, parameter_key, corridor_min, corridor_max, acceptable_min, acceptable_max) VALUES (?, ?, ?, ?, ?, ?)`
  )
  for (const aq of db.prepare('SELECT id FROM aquariums').all()) {
    for (const p of PARAMETER_CATALOG)
      ins.run(aq.id, p.key, p.min ?? null, p.max ?? null, p.acceptMin ?? null, p.acceptMax ?? null)
  }
}

function isoDaysAgo(days, hour = 9) {
  const d = new Date()
  d.setDate(d.getDate() - days)
  d.setHours(hour, 0, 0, 0)
  return d.toISOString()
}

export function seed() {
  upsertCatalog()

  const saltCount = db.prepare('SELECT COUNT(*) AS n FROM salts').get().n
  if (saltCount === 0) {
    const ins = db.prepare('INSERT INTO salts (brand, name, factor) VALUES (?, ?, ?)')
    ins.run('Tropic Marin', 'Pro Reef', SALT_GRAMS_PER_LITER_PER_PSU)
    ins.run('Tropic Marin', 'Classic', SALT_GRAMS_PER_LITER_PER_PSU)
    ins.run('Red Sea', 'Coral Pro Salt', SALT_GRAMS_PER_LITER_PER_PSU)
    ins.run('Aquaforest', 'Reef Salt', SALT_GRAMS_PER_LITER_PER_PSU)
  }

  const count = db.prepare('SELECT COUNT(*) AS n FROM aquariums').get().n
  if (count > 0) {
    ensureAquariumParameterDefaults()
    return
  }

  // Demo-Daten nur in Entwicklung; im Produktivbetrieb startet die App leer.
  const demo = process.env.NODE_ENV !== 'production' || process.env.KORALLABOR_DEMO === '1'
  const firstSalt = db.prepare('SELECT id FROM salts ORDER BY id LIMIT 1').get()
  if (!demo) {
    db.prepare('INSERT INTO aquariums (name, volume_liters, salt_id) VALUES (?, ?, ?)').run(
      'Mein Aquarium',
      100,
      firstSalt?.id ?? null
    )
    ensureAquariumParameterDefaults()
    return
  }

  const aqua = db
    .prepare('INSERT INTO aquariums (name, volume_liters, salt_id) VALUES (?, ?, ?)')
    .run('Riff 240 L', 240, firstSalt?.id ?? null)
  const aquariumId = Number(aqua.lastInsertRowid)
  ensureAquariumParameterDefaults()

  const m = db.prepare(
    'INSERT INTO measurements (aquarium_id, parameter_key, value, measured_at, source) VALUES (?, ?, ?, ?, ?)'
  )
  const series = {
    kh: [8.2, 8.3, 8.5, 8.4, 8.8, 9.0, 9.2, 9.4, 9.6],
    ca: [415, 420, 418, 425, 422, 420, 419, 421, 420],
    mg: [1310, 1300, 1295, 1290, 1285, 1280, 1282, 1279, 1280],
    sal: [35.0, 35.1, 35.0, 34.9, 35.0, 35.0, 35.2, 35.0, 35.0],
    no3: [3.2, 3.5, 4.0, 4.4, 4.1, 4.0, 3.8, 4.2, 4.0],
    po4: [0.04, 0.05, 0.05, 0.06, 0.06, 0.07, 0.06, 0.06, 0.06],
    ph: [8.15, 8.2, 8.18, 8.22, 8.2, 8.25, 8.2, 8.19, 8.2]
  }
  for (const [key, values] of Object.entries(series)) {
    values.forEach((v, idx) => {
      const daysAgo = Math.round(30 - idx * (30 / (values.length - 1)))
      m.run(aquariumId, key, v, isoDaysAgo(daysAgo, 9), 'manual')
    })
  }

  const prod = db.prepare(
    'INSERT INTO dosing_products (aquarium_id, name, kind, daily_target_ml, paused_until) VALUES (?, ?, ?, ?, ?)'
  )
  const link = db.prepare('INSERT INTO dosing_links (product_id, parameter_key, effect_per_ml) VALUES (?, ?, ?)')
  const khEffect = ((READY2REEF.khPer5mlPer100l / 5) * 100) / 240
  const caEffect = ((READY2REEF.caPer5mlPer100l / 5) * 100) / 240
  const p1 = Number(prod.run(aquariumId, 'Ready2Reef 1', 'linked', 12, null).lastInsertRowid)
  const p2 = Number(prod.run(aquariumId, 'Ready2Reef 2', 'linked', 8, null).lastInsertRowid)
  const p3 = Number(prod.run(aquariumId, 'Ready2Reef 3', 'linked', 4, null).lastInsertRowid)
  const p4 = Number(prod.run(aquariumId, 'Elementals Trace', 'additional', 2, null).lastInsertRowid)
  link.run(p1, 'kh', Math.round(khEffect * 10000) / 10000)
  link.run(p2, 'ca', Math.round(caEffect * 10000) / 10000)
  link.run(p3, 'mg', 0.5)

  const e = db.prepare('INSERT INTO dosing_entries (product_id, amount_ml, dosed_at) VALUES (?, ?, ?)')
  for (let d = 10; d >= 0; d--) {
    e.run(p1, 12, isoDaysAgo(d, 8))
    e.run(p2, 8, isoDaysAgo(d, 8))
    if (d % 2 === 0) e.run(p3, 4, isoDaysAgo(d, 8))
    e.run(p4, 2, isoDaysAgo(d, 8))
  }

  db.prepare(
    'INSERT INTO water_changes (aquarium_id, liters, salt_id, salinity_before, salinity_after, changed_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(aquariumId, 24, firstSalt?.id ?? null, 35.1, 35.0, isoDaysAgo(12, 10))
}
// ---- Push-Benachrichtigungen ----
db.exec(`
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  topics TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen TEXT
);
CREATE TABLE IF NOT EXISTS push_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  topic TEXT NOT NULL,
  subject TEXT NOT NULL,
  day TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  UNIQUE (topic, subject, day)
);
`)
