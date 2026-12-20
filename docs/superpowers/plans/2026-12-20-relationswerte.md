# Relationswerte und Messwert-Gliederung – Umsetzungsplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Messwerte folgen der Gliederung der Fauna-Marin-Wissensdatenbank (Basiswerte, Elemente mit Feinuntergruppen, Relationswerte, Upgrades); Relationswerte aus ICP-Reports werden importiert, eigene Relationen werden aus einer geschlossenen Messserie berechnet und mit Korridor-Ampel angezeigt.

**Architecture:** Relationen sind normale Katalog-Parameter mit `group_name = 'rel'`; importierte Werte liegen als Messungen in `measurements` (source `lab`), eigene Werte werden nur beim Laden der Übersicht aus der letzten geschlossenen Messserie berechnet und nie gespeichert. Formeln, Metadaten, Korridor-Vorschläge und FM-Links stehen zentral in `server/relations.js`; die Gliederung ist eine erweiterte `GROUP_ORDER` im Frontend.

**Tech Stack:** Node.js 24 (`node:sqlite`, `node:test`), Express 5, React 19, TypeScript, Vite, Biome.

**Spec:** Im Chat abgestimmtes Design vom 2026-12-20 – FM-Gliederung, Korridor-Vorschläge aus der FM-Share-Seite 261159 (Gauge-Zonen), keine Übernahme von FM-Texten (Urheberrecht), Links auf die Wissensdatenbank.

## Global Constraints

- Keine neuen Abhängigkeiten (weder Runtime noch Dev).
- Deutsch für UI-Texte, Kommentare und Commit-Messages (Projektkonvention).
- Biome-Stil: 2 Leerzeichen, keine Semikolons, einfache Anführungszeichen, JSX-Attribute doppelt.
- Keine Fauna-Marin-Texte übernehmen – nur Zahlen als Korridor-Vorschläge und ein Link auf die jeweilige Wissensdatenbank-Seite.
- Korridore sind Vorschläge (Defaults), pro Becken in den Einstellungen überschreibbar. Ein gespeicherter Korridor gewinnt; ein geleertes Feld fällt wie bisher auf den Katalog-Vorschlag zurück.
- Relationswerte nur aus einer geschlossenen Messserie: alle Eingangswerte mit demselben `measured_at`, Medium `tank`. Nie Werte verschiedener Zeitpunkte mischen.
- Beim ICP-Import gewinnen die Reportwerte; eigene Berechnung ersetzt sie nicht.
- Arbeit auf Branch `feat/relationswerte`, Integration per PR (`main` ist per Ruleset geschützt).
- Nach jedem Task `npm test` grün; am Ende `npm run check`.

## Review Focus

1. **Gekappte Gauge-Skalen im Share-HTML** – `gauge.set()` ist bei FM am Skalenende gekappt (Nitrat/PO₄ zeigt Gauge 130, im Text aber 293,08). Erwartung: Der Anzeigetext gewinnt, der Gauge ist nur Fallback. Pin: `parseShareHtml`-Test mit Gauge 130 und Text `1.200,5` (Task 3).
2. **Deutsche Zahlformate** – Tausenderpunkt und Dezimalkomma müssen gemeinsam gelesen werden (`1.200,5` = 1200.5, `1.262` = 1262, `293,08` = 293.08). Pin: derselbe Test (Task 3).
3. **Gemischte Messzeitpunkte** – Mg von gestern und Ca von heute dürfen nie eine Relation ergeben. Erwartung: nur Serien mit allen Eingaben zählen. Pin: `relationSeries`-Test (Task 1).
4. **Nullwerte / unter Nachweisgrenze** – Ein Jodwert 0 ist vorhanden, taugt aber nicht als Teiler. Erwartung: kein Wert, Hinweis auf den fehlenden Eingang. Pin: `computeRelations`-Test mit `{ f: 1, i: 0 }` (Task 1).
5. **„Nicht gemessen"-Abschnitte** – NPOC, SAK254 und TNb stehen im Report oft nur als Platzhalter; sie dürfen nicht als 0 importiert werden. Pin: `parseShareHtml`-Test mit `Nicht gemessen!` (Task 3).

---

### Task 1: Relationskatalog und Berechnung

**Files:**

- Create: `server/relations.js`
- Test: `server/relations.test.js`

**Interfaces:**

- Produces: `RELATIONS: Relation[]` · `RELATION_PARAMETERS: { key, short, label, unit, sort, group: 'rel', min, max, acceptMin, acceptMax }[]` · `computeRelations(values: Record<string, number | undefined>, relations?: Relation[]): Record<string, { value?: number, missing?: string[] }>` · `relationSeries(relation: Relation, rows: { parameter_key: string, value: number, measured_at: string }[]): { measured_at: string, value: number }[]`
- `Relation` ist `{ key, short, label, unit, sort, inputs: string[], calc?: (values: Record<string, number>) => number, corridor?: { min, max, acceptMin, acceptMax } | null, url: string, importOnly?: true }`.

- [ ] **Step 1: Failing Tests schreiben**

```js
// server/relations.test.js
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { computeRelations, RELATIONS, relationSeries } from './relations.js'

const close = (a, b) => Math.abs(a - b) < 1e-6
// Referenzwerte der Fauna-Marin-Share-Seite 261159
const share = {
  ca: 445,
  mg: 1262,
  sr: 8.52,
  k: 425,
  b: 5.62,
  cl: 19496.39,
  so4: 2711.38,
  s: 905,
  br: 66.1,
  f: 1.06,
  i: 0.0727,
  no3: 11.43,
  po4: 0.039,
  po4g: 0.11559,
  kh: 7.3,
  sal: 35.362
}

test('computeRelations: FM-Share 261159 ergibt die Referenzrelationen', () => {
  const r = computeRelations(share)
  assert.ok(close(r.rel_mg_ca.value, 2.835955056))
  assert.ok(close(r.rel_ca_sr.value, 52.230046949))
  assert.ok(close(r.rel_cl_so4.value, 7.19057823))
  assert.ok(close(r.rel_br_f.value, 62.358490566))
  assert.ok(close(r.rel_f_i.value, 14.580467675))
  assert.ok(close(r.rel_no3_po4.value, 293.076923077))
  assert.ok(close(r.rel_po4_i.value, 1.589903714))
  assert.ok(close(r.rel_po4_kh.value, 0.015834247))
  assert.ok(close(r.rel_ca_psu.value, 12.584072919))
})

test('computeRelations: fehlende Eingänge werden gemeldet, Nullteiler zählt als fehlend', () => {
  const r = computeRelations({ mg: 1262, i: 0 })
  assert.deepEqual(r.rel_mg_ca, { missing: ['ca'] })
  assert.deepEqual(r.rel_f_i, { missing: ['f'] })
  assert.equal(r.rel_br_f, undefined, 'ohne jeden Eingang gar kein Eintrag')
  assert.deepEqual(computeRelations({ f: 1, i: 0 }).rel_f_i, { missing: ['i'] })
})

test('relationSeries: nur geschlossene Messserien zählen', () => {
  const rel = RELATIONS.find((r) => r.key === 'rel_mg_ca')
  const rows = [
    { parameter_key: 'mg', value: 1200, measured_at: '2026-12-01T09:00:00.000Z' },
    { parameter_key: 'ca', value: 400, measured_at: '2026-12-01T09:00:00.000Z' },
    { parameter_key: 'mg', value: 1300, measured_at: '2026-12-10T09:00:00.000Z' }
  ]
  assert.deepEqual(relationSeries(rel, rows), [{ measured_at: '2026-12-01T09:00:00.000Z', value: 3 }])
})

test('RELATIONS: eindeutige Keys und schlüssige Korridore', () => {
  const keys = RELATIONS.map((r) => r.key)
  assert.equal(new Set(keys).size, keys.length)
  for (const r of RELATIONS) {
    assert.ok(r.url.startsWith('https://www.faunamarin.de/wissensdatenbank/'), r.key)
    if (!r.corridor) continue
    assert.ok(r.corridor.acceptMin <= r.corridor.min, r.key)
    assert.ok(r.corridor.min < r.corridor.max, r.key)
    assert.ok(r.corridor.acceptMax >= r.corridor.max, r.key)
  }
})
```

- [ ] **Step 2: Tests laufen lassen – sie müssen fehlschlagen**

Run: `node --test server/relations.test.js`
Expected: FAIL – `Cannot find module './relations.js'`

- [ ] **Step 3: `server/relations.js` implementieren**

Kopfkommentar: Relationskatalog nach der Gliederung der Fauna-Marin-Wissensdatenbank; die Korridor-Vorschläge stammen aus den Gauge-Zonen der öffentlichen Share-Seite einer ICP-Analyse (Grün = Korridor, Gelb = akzeptabel).

Exporte:

```js
const FM = 'https://www.faunamarin.de/wissensdatenbank'

// key, short, label, inputs, Formel, Korridor (min/max = grün, acceptMin/acceptMax = gelb außen), FM-Seite
export const RELATIONS = [
  /* Tabelle unten */
]

export const RELATION_PARAMETERS = RELATIONS.map((r) => ({
  key: r.key,
  short: r.short,
  label: r.label,
  unit: r.unit,
  sort: r.sort,
  group: 'rel',
  min: r.corridor?.min ?? null,
  max: r.corridor?.max ?? null,
  acceptMin: r.corridor?.acceptMin ?? null,
  acceptMax: r.corridor?.acceptMax ?? null
}))

export function computeRelations(values, relations = RELATIONS) {
  /* ... */
}
export function relationSeries(relation, rows) {
  /* ... */
}
```

Die Relationen in Anzeige-Reihenfolge (`sort` = 100 + Zeilenindex), `unit` ist überall `''` außer bei der Ionenbilanz (`'%'`):

| key         | short       | label                           | inputs   | Formel     | grün          | gelb außen     | FM-Seite                 |
| ----------- | ----------- | ------------------------------- | -------- | ---------- | ------------- | -------------- | ------------------------ |
| rel_mg_ca   | Mg/Ca       | Magnesium zu Calcium            | mg, ca   | mg/ca      | 2.7–3.6       | 2.5–3.9        | funktionsrelationen      |
| rel_ca_sr   | Ca/Sr       | Calcium zu Strontium            | ca, sr   | ca/sr      | 44–68         | 40–74          | funktionsrelationen      |
| rel_k_ca    | K/Ca        | Kalium zu Calcium               | k, ca    | k/ca       | –             | –              | funktionsrelationen      |
| rel_cl_so4  | Cl/SO₄      | Chlorid zu Sulfat               | cl, so4  | cl/so4     | 6.6–8         | 6–8.8          | funktionsrelationen      |
| rel_so4_s   | SO₄/S       | Sulfat zu Schwefel              | so4, s   | so4/s      | –             | –              | funktionsrelationen      |
| rel_br_f    | Br/F        | Bromid zu Fluorid               | br, f    | br/f       | 34–83         | 31–90          | funktionsrelationen      |
| rel_f_i     | F/I         | Fluorid zu Jod                  | f, i     | f/i        | 11–29         | 9–32           | funktionsrelationen      |
| rel_no3_po4 | NO₃/PO₄     | Nitrat zu Phosphat              | no3, po4 | no3/po4    | 90–110        | 81–121         | gesamtphosphat-zu-nitrat |
| rel_po4_i   | PO₄g/I      | Gesamtphosphat zu Jod           | po4g, i  | po4g/i     | 0.13–1.67     | 0.118–1.837    | gesamtphosphat-zu-jod    |
| rel_po4_kh  | PO₄g/KH     | Gesamtphosphat zu Karbonathärte | po4g, kh | po4g/kh    | 0.0031–0.0118 | 0.0028–0.01298 | karbonat-p-relation      |
| rel_ca_psu  | Ca/psu      | Calcium je psu                  | ca, sal  | ca/sal     | 11.1–12.9     | 10–14.1        | salinitaetslinie         |
| rel_mg_psu  | Mg/psu      | Magnesium je psu                | mg, sal  | mg/sal     | 33.3–42.6     | 30–46.8        | salinitaetslinie         |
| rel_sr_psu  | Sr/psu      | Strontium je psu                | sr, sal  | sr/sal     | 0.18–0.26     | 0.16–0.29      | salinitaetslinie         |
| rel_k_psu   | K/psu       | Kalium je psu                   | k, sal   | k/sal      | 10.6–12.4     | 9.63–13.64     | salinitaetslinie         |
| rel_b_psu   | B/psu       | Bor je psu                      | b, sal   | b/sal      | 0.11–0.16     | 0.1–0.176      | salinitaetslinie         |
| rel_cl_psu  | Cl/psu      | Chlorid je psu                  | cl, sal  | cl/sal     | 519–597       | 470–657        | salinitaetslinie         |
| rel_so4_psu | SO₄/psu     | Sulfat je psu                   | so4, sal | so4/sal    | 71–84         | 64–92          | salinitaetslinie         |
| fss         | FSS         | FSS-Wert                        | –        | nur Import | 80–120        | 70–130         | fss-wert                 |
| ionbalance  | Ionenbilanz | Ionenbilanz                     | –        | nur Import | -5–5          | -10–10         | ionenbilanz              |

`fss` und `ionbalance` tragen `importOnly: true` und keine `calc`. Die Ionenbilanz-Korridore (`-5…5` grün, `-10…10` gelb) sind aus dem FM-Text abgeleitet („deutliche Abweichungen über ±10 % sind ein Hinweis"), nicht aus dem Gauge – das Gauge der Share-Seite skaliert dort anders als der angezeigte Prozentwert.

`computeRelations`:

```js
export function computeRelations(values, relations = RELATIONS) {
  const out = {}
  for (const rel of relations) {
    if (rel.importOnly) continue
    const present = rel.inputs.filter((k) => values[k] != null)
    if (present.length === 0) continue
    const missing = rel.inputs.filter((k) => values[k] == null)
    if (missing.length > 0) {
      out[rel.key] = { missing }
      continue
    }
    const value = rel.calc(values)
    if (!Number.isFinite(value)) {
      out[rel.key] = { missing: rel.inputs.filter((k) => !values[k]) }
      continue
    }
    out[rel.key] = { value }
  }
  return out
}
```

`relationSeries` gruppiert `rows` nach `measured_at`, behält nur Zeitpunkte mit allen Eingaben und liefert `{ measured_at, value }` aufsteigend sortiert.

- [ ] **Step 4: Tests laufen lassen – sie müssen bestehen**

Run: `node --test server/relations.test.js`
Expected: PASS (4 Tests)

- [ ] **Step 5: Commit**

```bash
git add server/relations.js server/relations.test.js
git commit -m "feat: Relationskatalog mit Berechnung"
```

---

### Task 2: Parameterkatalog und Gruppen

**Files:**

- Modify: `server/db.js` (Import ab Zeile 4; `PARAMETER_CATALOG` ab Zeile 138)
- Modify: `src/lib/groups.ts` (`GROUP_ORDER`)

**Interfaces:**

- Consumes: `RELATION_PARAMETERS` aus Task 1.
- Produces: Katalog-Keys `rel_*`, `fss`, `ionbalance`, `npoc`, `sak254`, `tnb` mit `group_name` `rel` bzw. `upgrade`; `GROUP_ORDER`-IDs `rel` und `upgrade`.

- [ ] **Step 1: `server/db.js` erweitern**

Import oben ergänzen: `import { RELATION_PARAMETERS } from './relations.js'`

Am Ende des `PARAMETER_CATALOG`-Arrays (nach den Sonstige-Elementen) einfügen:

```js
  ...RELATION_PARAMETERS,

  // Upgrades (nur Labor)
  { key: 'npoc', short: 'NPOC', label: 'NPOC', unit: 'mg/l', sort: 140, group: 'upgrade' },
  { key: 'sak254', short: 'SAK254', label: 'SAK 254', unit: '1/m', sort: 141, group: 'upgrade' },
  { key: 'tnb', short: 'TNb', label: 'Gesamtstickstoff gebunden', unit: 'mg/l', sort: 142, group: 'upgrade' }
```

`upsertCatalog` und `ensureAquariumParameterDefaults` laufen unverändert über `PARAMETER_CATALOG` und decken die neuen Einträge mit ab – bestehende Korridor-Überschreibungen bleiben durch `INSERT OR IGNORE` unangetastet.

- [ ] **Step 2: `src/lib/groups.ts` erweitern**

```ts
export const GROUP_ORDER: { id: string; label: string }[] = [
  { id: 'basis', label: 'Basiswerte' },
  { id: 'physik', label: 'Physikalische Werte' },
  { id: 'makro', label: 'Makroelemente & Halogene' },
  { id: 'naehr', label: 'Nährstoffe' },
  { id: 'spuren', label: 'Spurenelemente' },
  { id: 'sonstige', label: 'Sonstige & Schadstoffe' },
  { id: 'rel', label: 'Relationswerte' },
  { id: 'upgrade', label: 'Upgrades' }
]
```

- [ ] **Step 3: Prüfen**

Run: `npm test && npm run typecheck && npm run lint`
Expected: grün. Manuell mit `npm run dev`: Die Einstellungen listen die Gruppen „Relationswerte" und „Upgrades", jeder Relationswert hat einen Vorschlags-Korridor (außer K/Ca und SO₄/S).

- [ ] **Step 4: Commit**

```bash
git add server/db.js src/lib/groups.ts
git commit -m "feat: Relations- und Upgrade-Parameter in den Katalog aufnehmen"
```

---

### Task 3: ICP-Import erweitern

**Files:**

- Modify: `server/labparse.js` (`ANCHOR_TO_KEY` ab Zeile ~95, Schleife in `parseShareHtml`)
- Test: `server/labparse.test.js`

**Interfaces:**

- Consumes: Katalog-Keys aus Task 2 (nur als Strings).
- Produces: `parseShareHtml` liefert Relationswerte und Makro-Ionen als `entries`; `Nicht gemessen`-Abschnitte fallen weg.

- [ ] **Step 1: Failing Tests ergänzen**

```js
test('parseShareHtml: Relationswerte kommen aus dem Anzeigetext statt aus dem gekappten Gauge', () => {
  const html = `
    <html><head><title>Fauna Marin Lab - Meerwasser-Analyse 261159</title></head><body>
    <a class="anchor" name="PO4Nitrate"></a>
      <div>Nitrat/PO 4 3- : 1.200,5 1200,5% des Idealwertes</div>
      <script>gauge.set(130);</script>
    <a class="anchor" name="MagnesiumCalcium"></a>
      <div>Magnesium/Kalzium: 2,84 90% des Idealwertes</div>
      <script>gauge.set(2.8359);</script>
    <a class="anchor" name="Ionbalance"></a>
      <div>Ionenbilanz: 2,4 % Idealwert: 0 %</div>
      <script>gauge.set(13.42103);</script>
    <a class="anchor" name="NPOC"></a>
      <div>NPOC Nicht gemessen!</div>
    </body></html>`
  const { entries } = parseShareHtml(html)
  const byKey = Object.fromEntries(entries.map((e) => [e.parameter_key, e.value]))
  assert.equal(byKey.rel_no3_po4, 1200.5, 'Textwert gewinnt gegen gekappten Gauge')
  assert.equal(byKey.rel_mg_ca, 2.84)
  assert.equal(byKey.ionbalance, 2.4, 'Ionenbilanz aus dem Text, nicht aus dem Gauge')
  assert.equal(byKey.npoc, undefined, 'Nicht gemessen wird nicht importiert')
})

test('parseShareHtml: Makro-Ionen, Gesamtphosphat und Silikat werden zugeordnet', () => {
  const html = `
    <a class="anchor" name="Sodium"></a><script>gauge.set(11569);</script>
    <a class="anchor" name="Chloride"></a><script>gauge.set(19496.39);</script>
    <a class="anchor" name="Sulfate"></a><script>gauge.set(2711.38);</script>
    <a class="anchor" name="Totalphosphate"></a><script>gauge.set(0.11559);</script>
    <a class="anchor" name="Silicate"></a><script>gauge.set(1.133);</script>
    <a class="anchor" name="Carbondioxide"></a><script>gauge.set(0.87);</script>`
  const { entries } = parseShareHtml(html)
  const byKey = Object.fromEntries(entries.map((e) => [e.parameter_key, e.value]))
  assert.equal(byKey.na, 11569)
  assert.equal(byKey.cl, 19496.39)
  assert.equal(byKey.so4, 2711.38)
  assert.equal(byKey.po4g, 0.11559)
  assert.equal(byKey.si, 1.133)
  assert.equal(byKey.co2, 0.87)
})
```

- [ ] **Step 2: Tests laufen lassen – sie müssen fehlschlagen**

Run: `node --test server/labparse.test.js`
Expected: FAIL – die neuen Keys fehlen (`undefined` statt Wert)

- [ ] **Step 3: `server/labparse.js` erweitern**

`ANCHOR_TO_KEY` ergänzen:

```js
Sodium: 'na', Chloride: 'cl', Sulfate: 'so4', Totalphosphate: 'po4g', Nitrite: 'no2',
Carbondioxide: 'co2', Conductivity: 'cond', Density: 'density', RealativeDensity: 'rel_density', Silicate: 'si',
MagnesiumCalcium: 'rel_mg_ca', CalciumStrontium: 'rel_ca_sr', ChlorideSulfate: 'rel_cl_so4',
BromineFluoride: 'rel_br_f', FluorideIodine: 'rel_f_i',
PO4Nitrate: 'rel_no3_po4', PO4Iodine: 'rel_po4_i', PO4KH: 'rel_po4_kh',
MagnesiumSalinity: 'rel_mg_psu', CalciumSalinity: 'rel_ca_psu', StrontiumSalinity: 'rel_sr_psu',
PotassiumSalinity: 'rel_k_psu', BoronSalinity: 'rel_b_psu', ChlorideSalinity: 'rel_cl_psu', SulfateSalinity: 'rel_so4_psu',
FSS: 'fss', Ionbalance: 'ionbalance', NPOC: 'npoc', SAK254: 'sak254', TNB: 'tnb'
```

Hilfsfunktionen (deutsche Zahlen: Tausenderpunkt nur ohne Komma entfernen):

```js
function plainText(html) {
  return String(html)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function germanNumber(raw) {
  let s = String(raw).trim()
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '')
  return Number(s)
}

// Anzeigetext statt Gauge: Der Gauge ist am Skalenende gekappt.
function displayedNumber(text) {
  const ion = text.match(/Ionenbilanz:\s*([-+]?[\d.,]+)\s*%/)
  if (ion) return germanNumber(ion[1])
  const m = text.match(/:\s*([-+]?[\d.,]+)\s+[\d.,]+\s*%\s*des Idealwertes/)
  return m ? germanNumber(m[1]) : null
}
```

In der Becken-Schleife von `parseShareHtml` die Gauge-Pflicht ersetzen:

```js
const plain = plainText(chunk)
if (/Nicht gemessen/i.test(plain.slice(0, 120))) continue
const gauge = chunk.match(/gauge\.set\((-?[\d.]+)\)/)
const gaugeValue = gauge ? Number(gauge[1]) : null
const value = displayedNumber(plain) ?? gaugeValue
if (value == null || !Number.isFinite(value)) continue
```

`belowLimit`, `seen` und die Unknown-Meldung bleiben wie bisher (`unknown` nutzt jetzt `value`).

Hinweis: Dynamic Elements und Relevanzlinie haben auf der Share-Seite keinen Einzelwert – die zugrunde liegenden Elemente werden bereits über ihre eigenen Anker importiert, hier kommt nichts Zusätzliches dazu.

- [ ] **Step 4: Tests laufen lassen – sie müssen bestehen**

Run: `node --test server/labparse.test.js`
Expected: PASS (alle bisherigen und die zwei neuen Tests)

- [ ] **Step 5: Commit**

```bash
git add server/labparse.js server/labparse.test.js
git commit -m "feat: ICP-Import um Relationswerte und fehlende Elemente erweitern"
```

---

### Task 4: Übersicht-API mit berechneten Relationswerten

**Files:**

- Modify: `server/relations.js` (neue Funktion `mergeComputedRelations`)
- Modify: `server/relations.test.js`
- Modify: `server/index.js` (Übersicht-Handler ~Zeile 700, `serializeParameter` ~Zeile 185)
- Modify: `src/types.ts` (`Parameter`, `Measurement.source`)

**Interfaces:**

- Consumes: `computeRelations`, `RELATIONS` aus Task 1.
- Produces: `mergeComputedRelations(params: T[], opts: { values?: Record<string, number>, measuredAt?: string | null, catalog?: Record<string, { short?: string }> }): T[]`; `Parameter` hat `computed?: boolean`, `missing?: string[]`, `source_url?: string | null`; `Measurement.source` umfasst `'computed'`.

- [ ] **Step 1: Failing Test für `mergeComputedRelations`**

```js
test('mergeComputedRelations: neueste Serie gewinnt gegen ältere Reportwerte, gleiche Serie bleibt', () => {
  const params = [
    { key: 'rel_mg_ca', last: { value: 2.5, measured_at: '2026-12-01T09:00:00.000Z' } },
    { key: 'rel_ca_sr', last: { value: 50, measured_at: '2026-12-20T09:00:00.000Z' } },
    { key: 'rel_f_i', last: null },
    { key: 'ca', last: { value: 445, measured_at: '2026-12-20T09:00:00.000Z' } }
  ]
  const out = mergeComputedRelations(params, {
    values: { mg: 1262, ca: 445, sr: 8.52, f: 1.06 },
    measuredAt: '2026-12-20T09:00:00.000Z',
    catalog: { i: { short: 'I' } }
  })
  assert.equal(out[0].last.source, 'computed')
  assert.ok(Math.abs(out[0].last.value - 2.835955056) < 1e-6)
  assert.equal(out[1].last.value, 50, 'Reportwert derselben Serie bleibt')
  assert.deepEqual(out[2].missing, ['I'])
  assert.equal(out[3].last.value, 445, 'Normale Parameter bleiben unberührt')
})
```

- [ ] **Step 2: Test laufen lassen – er muss fehlschlagen**

Run: `node --test server/relations.test.js`
Expected: FAIL – `mergeComputedRelations is not a function`

- [ ] **Step 3: `mergeComputedRelations` in `server/relations.js` implementieren**

```js
// Ergänzt berechnete Relationswerte für die Übersicht. Gespeicherte Werte
// derselben (oder einer neueren) Messserie bleiben unangetastet.
export function mergeComputedRelations(params, { values = {}, measuredAt = null, catalog = {} } = {}) {
  const computed = computeRelations(values)
  const byKey = Object.fromEntries(RELATIONS.map((r) => [r.key, r]))
  return params.map((p) => {
    if (!byKey[p.key]) return p
    if (p.last && measuredAt && p.last.measured_at >= measuredAt) return p
    const c = computed[p.key]
    if (c?.value != null) {
      return {
        ...p,
        computed: true,
        last: {
          parameter_key: p.key,
          value: c.value,
          measured_at: measuredAt,
          source: 'computed',
          medium: 'tank',
          note: null,
          reference: null
        }
      }
    }
    if (c?.missing?.length) return { ...p, computed: true, missing: c.missing.map((k) => catalog[k]?.short ?? k) }
    return p
  })
}
```

- [ ] **Step 4: Test laufen lassen – er muss bestehen**

Run: `node --test server/relations.test.js`
Expected: PASS

- [ ] **Step 5: `server/index.js` verdrahten**

Import ergänzen: `import { mergeComputedRelations } from './relations.js'`

`serializeParameter` ergänzt: `source_url: cat?.url ?? null`

Im Übersicht-Handler vor `params`:

```js
const seriesAt =
  db.prepare("SELECT MAX(measured_at) AS at FROM measurements WHERE aquarium_id = ? AND medium = 'tank'").get(aq.id)
    .at ?? null
const seriesValues = seriesAt
  ? Object.fromEntries(
      db
        .prepare(
          'SELECT parameter_key, value FROM measurements WHERE aquarium_id = ? AND medium = ? AND measured_at = ?'
        )
        .all(aq.id, 'tank', seriesAt)
        .map((r) => [r.parameter_key, r.value])
    )
  : {}
```

Das `rows.map(…)`-Ergebnis in `mergeComputedRelations(
  rows.map(…),
  { values: seriesValues, measuredAt: seriesAt, catalog: catalogByKey() }
)` wickeln.

- [ ] **Step 6: `src/types.ts` anpassen**

```ts
export type Measurement = {
  // …
  source?: 'manual' | 'lab' | 'computed'
  // …
}

export type Parameter = {
  // …
  computed?: boolean
  missing?: string[]
  source_url?: string | null
}
```

- [ ] **Step 7: Prüfen**

Run: `npm test && npm run typecheck`
Expected: grün

- [ ] **Step 8: Commit**

```bash
git add server/relations.js server/relations.test.js server/index.js src/types.ts
git commit -m "feat: berechnete Relationswerte in der Übersicht ausliefern"
```

---

### Task 5: Übersicht nach Gruppen gliedern

**Files:**

- Modify: `src/pages/Dashboard.tsx` (Kachel-Grid ~Zeile 143)
- Modify: `src/components/ParameterTile.tsx`
- Modify: `src/index.css`

**Interfaces:**

- Consumes: `GROUP_ORDER`, `groupParams` (Task 2), `Parameter.computed`, `Parameter.missing` (Task 4).

- [ ] **Step 1: Dashboard umbauen**

Imports ergänzen: `GROUP_ORDER, groupParams` aus `../lib/groups`, `Parameter` als Typ.

Das Kachel-Grid `<div className="grid grid-params">…</div>` ersetzen:

```tsx
const grouped = groupParams(ov.parameters)
const visible = (p: Parameter) =>
  p.group_name === 'rel'
    ? !!(p.last || p.missing?.length)
    : !!(p.last || p.corridor_min != null || p.corridor_max != null)
// im JSX:
{
  GROUP_ORDER.map((g) => {
    const list = (grouped[g.id] || []).filter(visible)
    if (list.length === 0) return null
    return (
      <section key={g.id} style={{ marginBottom: 16 }}>
        <h2 className="group-head">{g.label}</h2>
        <div className="grid grid-params">
          {list.map((p) => (
            <ParameterTile
              key={p.key}
              p={p}
              selected={p.key === chartParam}
              onClick={() => {
                setDetailKey(p.key)
                if (p.group_name !== 'rel') setChartParam(p.key)
              }}
            />
          ))}
        </div>
      </section>
    )
  })
}
```

Relationswerte öffnen nur den Detail-Dialog, nicht den großen Verlauf (für berechnete Werte gibt es keine gespeicherten Messungen).

- [ ] **Step 2: `ParameterTile` ergänzen**

Quellen-Badge: bei `p.last?.source === 'computed'` den Badge `berechnet` zeigen, bei `'lab'` wie bisher `Labor`.

Korridor-Zeile: bei fehlenden Eingängen `Fehlt: Mg, Ca` anzeigen (`p.missing.join(', ')`), sonst den Korridor-Text wie bisher.

- [ ] **Step 3: CSS ergänzen**

```css
.group-head {
  margin: 0 0 8px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--muted);
}
```

- [ ] **Step 4: Prüfen**

Run: `npm run typecheck && npm run lint`
Expected: grün. Manuell mit `npm run dev`: Die Übersicht zeigt die Gruppen in `GROUP_ORDER`-Reihenfolge, Relationswerte mit Wert oder „Fehlt: …", ohne Relations-Kacheln, wenn nichts gemessen ist.

- [ ] **Step 5: Commit**

```bash
git add src/pages/Dashboard.tsx src/components/ParameterTile.tsx src/index.css
git commit -m "feat: Übersicht nach Messwert-Gruppen gliedern"
```

---

### Task 6: Detail-Dialog mit Hinweis und FM-Link

**Files:**

- Modify: `src/components/ParameterModal.tsx`
- Modify: `src/types.ts` (falls Task 4 Feldnamen noch nicht enthält)

**Interfaces:**

- Consumes: `Parameter.computed`, `Parameter.missing`, `Parameter.source_url`.

- [ ] **Step 1: Dialog ergänzen**

Nach der `card-sub`-Zeile:

```tsx
{
  parameter.computed && (
    <div className="callout" style={{ margin: '10px 0' }}>
      Berechnet aus der Messserie
      {parameter.last ? ` vom ${fmtDateTime(parameter.last.measured_at)}` : ''} – kein Laborwert.
    </div>
  )
}
{
  parameter.missing?.length ? (
    <div className="callout low" style={{ margin: '10px 0' }}>
      Für die Berechnung fehlen: {parameter.missing.join(', ')}.
    </div>
  ) : null
}
{
  parameter.source_url && (
    <p style={{ fontSize: 12, margin: '0 0 10px' }}>
      <a href={parameter.source_url} target="_blank" rel="noreferrer">
        Hintergründe in der Fauna-Marin-Wissensdatenbank
      </a>
    </p>
  )
}
```

Die Navigationszeile, `CorridorChart` und Tabelle nur rendern, wenn `!(parameter.computed && rows.length === 0)`.

- [ ] **Step 2: Prüfen**

Run: `npm run typecheck && npm run lint`
Expected: grün. Manuell: Klick auf eine berechnete Relationskachel zeigt Wert, Serie-Hinweis und FM-Link; eine Kachel ohne Wert zeigt die fehlenden Eingänge.

- [ ] **Step 3: Commit**

```bash
git add src/components/ParameterModal.tsx src/types.ts
git commit -m "feat: Relationswerte im Detail-Dialog einordnen"
```

---

### Task 7: Erfassungsformular ausnehmen

**Files:**

- Modify: `src/pages/MeasurementForm.tsx` (Gruppenschleife ~Zeile 135)

**Interfaces:**

- Consumes: `GROUP_ORDER` mit `rel` (Task 2).

- [ ] **Step 1: Relationsgruppe ausblenden**

In der `GROUP_ORDER.map`-Schleife des manuellen Formulars zu Beginn:

```tsx
// Relationswerte werden berechnet bzw. importiert, nicht von Hand erfasst.
if (g.id === 'rel') return null
```

- [ ] **Step 2: Prüfen**

Run: `npm run typecheck && npm run lint`
Expected: grün. Manuell: Das Formular zeigt Basiswerte, Element-Gruppen und Upgrades, aber keine Relations-Eingabefelder.

- [ ] **Step 3: Commit**

```bash
git add src/pages/MeasurementForm.tsx
git commit -m "feat: Relationswerte im Erfassungsformular ausnehmen"
```

---

### Task 8: Einstellungen und Dokumentation

**Files:**

- Modify: `src/pages/Settings.tsx` (Karte „Korridor pro Messwert", ~Zeile 478)
- Modify: `README.md` (Einleitung)

- [ ] **Step 1: Hinweistext in den Einstellungen ergänzen**

`card-sub` der Korridor-Karte: hinter „… frei anpassbar." ergänzen:

```
Relationskorridore sind Vorschläge aus der Fauna-Marin-Wissensdatenbank und
lassen sich hier pro Becken überschreiben.
```

- [ ] **Step 2: README ergänzen**

Einleitungssatz: „Messwerte erfassen" → „Messwerte nach der Fauna-Marin-Gliederung erfassen (inkl. berechneter Relationswerte)".

- [ ] **Step 3: Gesamtprüfung**

Run: `npm run check`
Expected: lint, typecheck und Tests grün.

- [ ] **Step 4: Commit**

```bash
git add src/pages/Settings.tsx README.md
git commit -m "docs: Relationskorridore und Gliederung dokumentieren"
```
