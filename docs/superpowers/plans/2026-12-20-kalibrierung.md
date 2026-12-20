# Kalibrierung von Messwerten – Implementierungsplan

> **Für ausführende Agenten:** REQUIRED SUB-SKILL: `superpowers:subagent-driven-development` (empfohlen) oder `superpowers:executing-plans`. Schritte sind Checkboxen.

**Ziel:** Manuelle Messwerte je Parameter an ICP-Laborwerten kalibrieren; Originale bleiben erhalten, korrigierte Werte werden zusätzlich gespeichert, und Ansichten/Dosierung schalten global zwischen beiden um.

**Architektur:** Kalibrierungsfenster beliebiger Länge speichern Koeffizienten je Parameter; beim Anwenden werden `calibrated_value` und `calibration_id` an den manuellen Messzeilen gesetzt. Der Server rechnet Übersicht, Relationswerte und Dosierungsvorschläge wahlweise mit Original- oder Korrekturwerten (`?calibration=1`). Layout nach Stitch-Vorlage A (Tabelle).

**Tech-Stack:** Express 5, node:sqlite, React 19, TypeScript, Vite, node:test.

**Spec:** Design aus der Unterhaltung vom 20.12.2026 (Kurzfassung unten); keine Spec-Datei im Repo.

## Design-Kurzfassung

- Paare: gleicher lokaler Kalendertag, `medium = 'tank'`, pro Parameter die manuelle Messung, die zeitlich am nächsten an der ICP-Probenentnahme liegt. ICP-Zeilen „unter Nachweisgrenze“ und manuelle Werte ≤ 0 (nur für den Faktor) zählen nicht.
- Versatz = Median(ICP − manuell), Faktor = Median(ICP / manuell).
- Methode je Parameter und Fenster: `auto` (Versatz; Faktor, wenn der Versatz Werte negativ machen würde), `offset`, `factor`, `off`.
- Fenster sind frei wählbar, dürfen sich überschneiden. Eine Messzeile gehört höchstens einem Fenster; Überschreiben nur bestätigt.
- Korrigiert werden nur manuelle Becken-Messungen innerhalb des Fensters; Laborzeilen nie.
- Globaler Schalter „Kalibriert“ im Header, Startzustand aus den Einstellungen (`calibration_default`).
- Entscheidungen: Neuberechnung beim Löschen eines Fensters; automatische Korrektur neuer manueller Messungen aus dem neuesten passenden Fenster; keine Kalibrierung von Osmosewerten; Fenster nachträglich bearbeiten gibt es nicht (löschen und neu anwenden).

## Globale Vorgaben

- Deutsch als UI-Sprache; `DESIGN.md` beachten (Tokens, 11 px Minimum, Tabellen in `.table-scroll`, kein Hellmodus).
- Keine neuen npm-Abhängigkeiten.
- Server-Routen in `server/index.js`, Migrationen über `addColumn` in `server/db.js`.
- Tests nur für reine Module (`server/*.test.js`, `src/lib/*.test.js`); Routen und React-Seiten über `npm run check` und manuellen Smoke.
- Branch `feat/kalibrierung`.

## Review Focus

1. Zeitzone: eine Messung um 23:30 UTC gehört lokal evtl. zum Folgetag – Paarung nach lokalem Tag, nicht nach UTC-Datum.
2. ICP unter Nachweisgrenze (Wert 0 / „<“) darf weder als Paar zählen noch einen Faktor verfälschen.
3. Manueller Wert 0 oder negativ: Faktor ist unbrauchbar (Division durch 0), Versatz muss trotzdem funktionieren.
4. Versatz, der kleine Werte negativ macht: Automatik nimmt Faktor; erzwungener Versatz klemmt bei 0 und wird als geklemmt gemeldet.
5. Überlappende Fenster: Löschen des neueren darf die Korrektur älterer Fenster nicht verlieren – Neuberechnung.

## Dateien

- Neu: `server/calibration.js`, `server/calibration.test.js`, `src/lib/display.ts`, `src/lib/display.test.js`, `src/pages/Calibration.tsx`
- Ändern: `server/db.js`, `server/settings.js`, `server/index.js`, `src/types.ts`, `src/api.ts`, `src/App.tsx`, `src/components/Layout.tsx`, `src/pages/Measurements.tsx`, `src/pages/Dashboard.tsx`, `src/pages/Dosing.tsx`, `src/pages/MeasurementForm.tsx`, `src/pages/Settings.tsx`

---

### Task 1: Kalibrierungs-Mathematik

**Dateien:** Neu `server/calibration.js`; Test `server/calibration.test.js`

**Schnittstellen (erzeugt):**
`localDayOf(iso)`, `median(values)`, `pairSamples(measurements, { from, to })`, `coefficientsFor(pairs)`, `resolveMethod({ choice, offset, factor, manualValues })`, `correctionFor({ method, offset, factor, value })`

- [ ] **Schritt 1: Fehlschlagende Tests schreiben**

```js
import assert from 'node:assert/strict'
import test from 'node:test'
import { coefficientsFor, correctionFor, median, pairSamples, resolveMethod } from './calibration.js'

const at = (day, time) => new Date(`${day}T${time}`).toISOString()
const m = (id, key, value, measured_at, source = 'manual', medium = 'tank', note = null) => ({
  id,
  parameter_key: key,
  value,
  measured_at,
  source,
  medium,
  note
})

test('median: ungerade, gerade, leer', () => {
  assert.equal(median([3, 1, 2]), 2)
  assert.equal(median([4, 1, 3, 2]), 2.5)
  assert.equal(median([]), null)
})

test('pairSamples paart gleichen lokalen Tag mit der zeitlich nächsten manuellen Messung', () => {
  const rows = [
    m(1, 'kh', 8.0, at('2026-12-04', '08:00')),
    m(2, 'kh', 8.2, at('2026-12-04', '18:00')),
    m(3, 'kh', 7.4, at('2026-12-04', '11:00'), 'lab'),
    m(4, 'kh', 9.9, at('2026-12-03', '08:00'))
  ]
  const pairs = pairSamples(rows, { from: '2026-09-20', to: '2026-12-20' }).kh
  assert.equal(pairs.length, 1)
  assert.equal(pairs[0].manual.id, 1)
  assert.equal(pairs[0].lab.value, 7.4)
})

test('pairSamples ignoriert Osmose und Nachweisgrenze', () => {
  const rows = [
    m(1, 'kh', 8.0, at('2026-12-04', '08:00')),
    m(2, 'kh', 7.4, at('2026-12-04', '11:00'), 'lab', 'osmosis'),
    m(3, 'kh', 0, at('2026-12-04', '11:00'), 'lab', 'tank', 'unter Nachweisgrenze')
  ]
  assert.deepEqual(pairSamples(rows, { from: '2026-12-04', to: '2026-12-04' }), {})
})

test('coefficientsFor liefert Median-Versatz und -Faktor', () => {
  const c = coefficientsFor([
    { manual: { value: 8.0 }, lab: { value: 7.4 } },
    { manual: { value: 8.2 }, lab: { value: 7.5 } },
    { manual: { value: 0 }, lab: { value: 0.01 } }
  ])
  assert.equal(Math.round(c.offset * 100) / 100, -0.7)
  assert.equal(c.pairsCount, 3)
})

test('resolveMethod: Automatik weicht auf den Faktor aus, wenn der Versatz negativ macht', () => {
  assert.equal(resolveMethod({ choice: 'auto', offset: -0.04, factor: 2, manualValues: [0.01, 0.05] }), 'factor')
  assert.equal(resolveMethod({ choice: 'auto', offset: -0.6, factor: 0.9, manualValues: [8, 9] }), 'offset')
  assert.equal(resolveMethod({ choice: 'off', offset: -0.6, factor: 0.9, manualValues: [8] }), 'off')
})

test('correctionFor rechnet Versatz und Faktor', () => {
  assert.equal(Math.round(correctionFor({ method: 'offset', offset: -0.6, value: 8.2 }) * 10) / 10, 7.6)
  assert.equal(Math.round(correctionFor({ method: 'factor', factor: 0.925, value: 8 }) * 1000) / 1000, 7.4)
})
```

- [ ] **Schritt 2: Fehlschlag prüfen** – `node --test server/calibration.test.js` → FAIL (Modul fehlt).
- [ ] **Schritt 3: `server/calibration.js` implementieren**
  - `localDayOf` nutzt `localDay(new Date(iso))` aus `server/clock.js`.
  - `pairSamples`: Bereich auf `from <= Tag <= to` filtern; Laborzeilen `source === 'lab' && medium === 'tank' && note !== 'unter Nachweisgrenze'`; manuelle Zeilen `source === 'manual' && medium === 'tank'`, gruppiert nach `key|Tag`; je Laborzeile die manuelle mit kleinster Zeitdifferenz nehmen (Gleichstand: spätere Messung).
  - `coefficientsFor`: Versatz-Median über alle Paare, Faktor-Median nur über Paare mit `manual.value > 0`.
  - `resolveMethod`: `off` → off; `offset` → offset (falls vorhanden); `factor` → factor, sonst offset; `auto` → offset, außer `manualValues.some(v => v + offset < 0)` und Faktor vorhanden → factor.
  - `correctionFor`: offset → `value + offset`, factor → `value * factor`, off/unbekannt → null.
- [ ] **Schritt 4: Grün prüfen** – `node --test server/calibration.test.js` → PASS.
- [ ] **Schritt 5: Commit** – `git commit -m "feat: Kalibrierungsmathematik fuer Messwerte"`

---

### Task 2: Schema und Einstellungen

**Dateien:** `server/db.js`, `server/settings.js`, `server/index.js` (Settings-Routen)

**Schnittstellen (erzeugt):** Tabellen `calibrations`, `calibration_values`; Spalten `measurements.calibrated_value`, `measurements.calibration_id`; `calibrationDefault()`; Settings-Key `calibration_default` (`'original' | 'calibrated'`).

- [ ] **Schritt 1: Schema in `server/db.js` ergänzen** (im `db.exec`-Block bzw. danach):

```sql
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
```

Dazu `addColumn('measurements', 'calibrated_value', 'REAL')` und `addColumn('measurements', 'calibration_id', 'INTEGER')`.

- [ ] **Schritt 2: `server/settings.js`** – `export const CALIBRATION_DEFAULT = 'calibration_default'`, `CALIBRATION_DEFAULT_VALUE = 'original'` und `export const calibrationDefault = () => getSetting(CALIBRATION_DEFAULT, CALIBRATION_DEFAULT_VALUE)`.
- [ ] **Schritt 3: Routen in `server/index.js`** – `GET /api/settings` liefert zusätzlich `calibration_default`; `PUT /api/settings` akzeptiert den Schlüssel und antwortet bei unbekanntem Wert mit 400 (erlaubt: `original`, `calibrated`).
- [ ] **Schritt 4: Verifizieren** – `npm run lint && npm test`; danach `npm run dev:server` starten und prüfen, dass die Migration ohne Fehler durchläuft, `GET /api/settings` den neuen Schlüssel enthält und `PUT` ihn speichert.
- [ ] **Schritt 5: Commit** – `git commit -m "feat: Kalibrierungs-Schema und Anzeige-Einstellung"`

---

### Task 3: Vorschau-API

**Dateien:** `server/index.js`

**Schnittstellen:**

- Erzeugt: `buildCalibrationPreview(aquariumId, from, to)` (intern), `calibrationRows(aquariumId, from, to)` (intern), `validDay(value)` (intern).
- Erzeugt: `POST /api/aquariums/:id/calibration/preview` mit `{ period_from, period_to }` →
  `{ period_from, period_to, overlaps, parameters: [{ parameter_key, short, label, unit, pairs: [{ day, manualId, manualValue, manualAt, labValue, labAt }], offset, factor, auto_method, resolved_method }] }`.

- [ ] **Schritt 1: Hilfen implementieren**
  - `validDay = /^\d{4}-\d{2}-\d{2}$/` plus echte Datumsprüfung; `from > to` → 400.
  - `calibrationRows`: ISO-Grenzen aus lokalen Tagen (`new Date(\`${from}T00:00:00\`)`bis Folgetag nach`to`), mit einem Tag Rand, `medium = 'tank'`, per SQL-Bereich filtern.
  - `buildCalibrationPreview`: `pairSamples` → je Parameter `coefficientsFor`, `auto_method = resolveMethod({ choice: 'auto', ... })`, `targets` = alle manuellen Becken-Zeilen im Bereich, `manualValues` aus `targets`; `overlaps` = Summe der `targets` mit `calibration_id != null` über Parameter mit Paaren; nach `parameters.sort` sortieren.
- [ ] **Schritt 2: Route `POST /api/aquariums/:id/calibration/preview`** anlegen; öffentliche Felder zurückgeben, interne (`targets`, `manualValues`, `sort`) weglassen; 404 bei unbekanntem Aquarium.
- [ ] **Schritt 3: Verifizieren** – `npm run lint`; Server starten, für ein Becken mit manuellen und Laborwerten desselben Tages die Route per `curl` aufrufen und Versatz/Faktor/Paare gegen die Messwerte prüfen; Zeitraum ohne Paare → leere `parameters`.
- [ ] **Schritt 4: Commit** – `git commit -m "feat: Kalibrierungs-Vorschau berechnet Paare und Koeffizienten"`

---

### Task 4: Anwenden, Liste, Löschen, Neu-Anwenden, Auto-Korrektur

**Dateien:** `server/index.js`

**Schnittstellen:**

- `POST /api/aquariums/:id/calibrations` `{ period_from, period_to, methods?, overwrite? }` → 201 `{ calibration, corrected, overwritten, parameters }`; bei Überlappung ohne `overwrite` → 409 `{ error, overlaps }`.
- `GET /api/aquariums/:id/calibrations` → `[{ id, period_from, period_to, applied_at, created_at, parameters, corrected, missing }]`.
- `DELETE /api/calibrations/:id` → `{ deleted, cleared, recomputed }`.
- `POST /api/calibrations/:id/reapply` → `{ corrected }`.
- Intern: `applyNewestCalibration(measurementId)`, `recomputeCorrection(measurementId)`.

- [ ] **Schritt 1: Hilfen implementieren**
  - `recomputeCorrection(id)`: Messzeile laden; nicht manuell/Becken → Korrektur leeren. Sonst neuestes Fenster (`calibrations JOIN calibration_values`, Zeitraum enthält den lokalen Tag, `ORDER BY applied_at DESC, id DESC LIMIT 1`) nehmen und `calibrated_value = max(0, correctionFor(...))`, `calibration_id` setzen; ohne Fenster beides auf NULL.
  - `applyNewestCalibration(id)`: wie oben, aber nur setzen, wenn ein Fenster existiert (nach jedem Insert manueller Zeilen aufrufen – `POST /measurements` und CSV-Import).
- [ ] **Schritt 2: Anwenden**
  - Vorschau bauen; ohne Parameter → 400.
  - Methodenwahl aus `methods` (Default `auto`) mit `resolveMethod` auflösen; `off` fliegt raus.
  - `targets` sammeln; `overlaps` zählen; ohne `overwrite` 409.
  - Kalibrierungszeile einfügen (`applied_at = nowIso()`), je Parameter eine Zeile in `calibration_values`, dann je Ziel `UPDATE measurements SET calibrated_value = ?, calibration_id = ? WHERE id = ?`.
- [ ] **Schritt 3: Liste, Löschen, Neu-Anwenden**
  - Liste: Parameter aus `calibration_values` joinen; `corrected = COUNT(*) WHERE calibration_id = ?`; `missing` = manuelle Becken-Zeilen im Zeitraum für die Parameter mit `calibration_id IS NULL`.
  - Löschen: betroffene IDs merken, Kalibrierung löschen (Cascade), danach `recomputeCorrection` je ID.
  - Neu-Anwenden: gespeicherte Koeffizienten auf manuelle Zeilen im Zeitraum anwenden, die noch `calibration_id IS NULL` haben.
- [ ] **Schritt 4: Verifizieren** – `npm run lint && npm test`; per `curl`: Vorschau → Anwenden → `GET measurements` zeigt `calibrated_value` nur an manuellen Zeilen im Zeitraum; zweites überlappendes Fenster → 409, mit `overwrite` → 201; Fenster löschen → ältere Korrektur wird wiederhergestellt oder Wert geleert; neue manuelle Messung im Zeitraum → automatisch korrigiert.
- [ ] **Schritt 5: Commit** – `git commit -m "feat: Kalibrierungsfenster anwenden, auflisten und sicher loeschen"`

---

### Task 5: Anzeige-Modus in Übersicht, Relationswerten und Dosierung

**Dateien:** `server/index.js`

**Schnittstellen:** `GET /api/aquariums/:id/overview?calibration=1`, `GET /api/aquariums/:id/suggestions?calibration=1`; intern `shownValue(row, calibrated)`.

- [ ] **Schritt 1: Helper** – `const shownValue = (row, calibrated) => (calibrated && row?.calibrated_value != null ? row.calibrated_value : row?.value)`.
- [ ] **Schritt 2: `lastByParam`-Nutzer** – in `suggestionsFor(aquariumId, calibrated)` und in `/overview` die Zeilen auf `{ ...row, value: shownValue(row, calibrated) }` abbilden; `historyByParam` und die Spark-Abfrage um `calibrated_value` erweitern und ebenso abbilden.
- [ ] **Schritt 3: Relations-Eingänge** – `seriesValues` für `mergeComputedRelations` mit `shownValue` füllen; `/overview?calibration=1` reicht das Flag an `suggestionsFor` weiter; `/suggestions` ebenfalls.
- [ ] **Schritt 4: Verifizieren** – `npm run lint && npm test`; nach angewendetem Fenster `GET /overview` mit und ohne `calibration=1` vergleichen: `parameters[].last.value`, `spark`, `suggestions[].value` müssen sich nur bei vorhandener Korrektur unterscheiden.
- [ ] **Schritt 5: Commit** – `git commit -m "feat: Uebersicht und Dosierung wahlweise mit kalibrierten Werten"`

---

### Task 6: ICP-Import mit Tag und Abweichungs-Hinweis

**Dateien:** `server/index.js` (lab-import), `src/pages/MeasurementForm.tsx`, `src/api.ts`

**Schnittstellen:** Lab-Import-Antwort erweitert um `compare: [{ parameter_key, manual_value, manual_at, lab_value, diff }]`; Frontend-Zustand `labDay`, `labTime`, `labResult`.

- [ ] **Schritt 1: Server** – in `POST /api/aquariums/:id/lab-import` nach dem Insert je importiertem Parameter die zeitlich nächste manuelle Becken-Messung desselben lokalen Tages suchen (nur wenn vorhanden) und `compare` mit `diff = lab_value - manual_value` zurückgeben.
- [ ] **Schritt 2: Frontend-Datumsfelder** – im Labor-Modus zwei Felder: `Datum` (`type="date"`, Pflicht) und `Uhrzeit` (`type="time"`, Default `12:00`); bei erfolgreichem Share-Abruf aus `meta.measuredAt` vorbelegen. `measured_at = new Date(\`${labDay}T${labTime}\`).toISOString()`.
- [ ] **Schritt 3: Ergebnis statt sofortiger Navigation** – nach `labImport` nicht mehr direkt navigieren, sondern `labResult` setzen: Werte importiert, Tabelle der Abweichungen (`fmtNum`, Einheit aus `params`), Buttons „Zur Kalibrierung“ (`navigate('/kalibrierung', { state: { periodFrom: day − 90 Tage, periodTo: labDay } })`) und „Fertig“ (`navigate('/messungen')`).
- [ ] **Schritt 4: Verifizieren** – `npm run typecheck && npm run lint`; ICP mit Proben-Nummer importieren, Datum auf einen Tag mit manueller Messung setzen, Abweichungen gegen die Tabelle prüfen.
- [ ] **Schritt 5: Commit** – `git commit -m "feat: ICP-Import mit Proben-Tag und Abweichung zur manuellen Messung"`

---

### Task 7: Frontend-Basis – Typen, API-Client, Anzeige-Helfer

**Dateien:** `src/types.ts`, `src/api.ts`, neu `src/lib/display.ts`, Test `src/lib/display.test.js`

**Schnittstellen (erzeugt):**
`shownValue(m, calibrated)`, `isCorrected(m)`; Typen `CalibrationPair`, `CalibrationPreviewRow`, `CalibrationPreview`, `CalibrationMethodChoice`, `CalibrationWindow`; API `previewCalibration`, `applyCalibration`, `calibrations`, `deleteCalibration`, `reapplyCalibration`; `overview(id, calibrated?)`, `suggestions(id, calibrated?)`.

- [ ] **Schritt 1: Test schreiben**

```js
import assert from 'node:assert/strict'
import test from 'node:test'
import { isCorrected, shownValue } from './display.ts'

test('shownValue zeigt kalibriert nur, wenn ein Korrekturwert existiert', () => {
  assert.equal(shownValue({ value: 8.0, calibrated_value: 7.4 }, true), 7.4)
  assert.equal(shownValue({ value: 8.0, calibrated_value: null }, true), 8.0)
  assert.equal(shownValue({ value: 8.0, calibrated_value: 7.4 }, false), 8.0)
})

test('isCorrected erkennt gespeicherte Korrekturen', () => {
  assert.equal(isCorrected({ calibrated_value: 7.4 }), true)
  assert.equal(isCorrected({ calibrated_value: null }), false)
})
```

- [ ] **Schritt 2: Fehlschlag prüfen** – `node --test src/lib/display.test.js` → FAIL.
- [ ] **Schritt 3: Implementieren** – `display.ts` mit den zwei Funktionen (`Pick<Measurement, ...>`); `Measurement` um `calibrated_value?`, `calibration_id?` erweitern; `AppSettings` um `calibration_default: 'original' | 'calibrated'`; Kalibrierungs-Typen; API-Methoden mit Query-Parametern `?calibration=1`.
- [ ] **Schritt 4: Grün prüfen** – `node --test src/lib/display.test.js` → PASS, dann `npm run typecheck`.
- [ ] **Schritt 5: Commit** – `git commit -m "feat: Kalibrierungs-Typen und API-Client im Frontend"`

---

### Task 8: Kalibrierungsseite

**Dateien:** neu `src/pages/Calibration.tsx`; `src/App.tsx` (Route), `src/components/Layout.tsx` (Nav-Link)

**Schnittstellen:** Route `/kalibrierung`; liest `location.state?.periodFrom/periodTo`; nutzt `api.previewCalibration`, `api.applyCalibration`, `api.calibrations`, `api.deleteCalibration`, `api.reapplyCalibration`.

- [ ] **Schritt 1: Seite anlegen** (Stitch A als Vorlage, nur bestehende CSS-Klassen)
  - Karte „Neues Kalibrierungsfenster“: zwei Datumsfelder, Chips 30/90/180 Tage, „Vorschau berechnen“.
  - Vorschau-Karte: Kopf mit Zeitraum, Badge Parameterzahl, Button „Anwenden · n Werte“; Tabelle Parameter, Paare, „Manuell → ICP“, Versatz, Faktor, Methode (Segment `Auto|Versatz|Faktor|aus`, Faktor deaktiviert wenn null), Hinweis (`nur 1 Paar` gelb, `ok` grün, `kein Faktor` gedämpft); je Zeile `details` „Paare ansehen“ mit Tag, manuellem Wert + Uhrzeit und ICP-Wert.
  - Überlappungs-Warnung mit Checkbox „Bestehende Korrekturen überschreiben“ (setzt `overwrite`).
  - Karte „Gespeicherte Fenster“: Zeitraum, Parameter-Kürzel, korrigierte Werte, angewendet am, Buttons „Neu anwenden“ (nur bei `missing > 0`) und „Löschen“ (mit `confirm`).
  - Startzeitraum: `state` aus Task 6, sonst letzte 90 Tage (`dayStr` aus `src/lib/format.ts`).
- [ ] **Schritt 2: Verdrahten** – Route in `App.tsx`, Nav-Link „Kalibrierung“ in `Layout.tsx`.
- [ ] **Schritt 3: Verifizieren** – `npm run typecheck && npm run lint`; `npm run dev`: Fenster mit Demo-Daten anlegen (manuell + Labor am selben Tag), Vorschau, Methoden umschalten, anwenden, überschreiben, löschen.
- [ ] **Schritt 4: Commit** – `git commit -m "feat: Kalibrierungsseite mit Vorschau und Fensterverwaltung"`

---

### Task 9: Globaler Schalter und Ansichten

**Dateien:** `src/App.tsx`, `src/components/Layout.tsx`, `src/pages/Measurements.tsx`, `src/pages/Dashboard.tsx`, `src/pages/Dosing.tsx`, `src/pages/Settings.tsx`

**Schnittstellen:** Context erweitert um `calibrated: boolean`, `setCalibrated(v)`; Settings-Karte „Kalibrierung“ mit `api.updateSettings({ calibration_default })`.

- [ ] **Schritt 1: Context** – in `App.tsx` `calibrated`-State und einmaliges Laden von `api.settings()` (Startwert `calibration_default === 'calibrated'`); im Provider bereitstellen.
- [ ] **Schritt 2: Header** – in `Layout.tsx` neben der Aquarium-Auswahl eine Checkbox „Kalibriert“ mit `checked={calibrated}`.
- [ ] **Schritt 3: Ansichten**
  - `Measurements.tsx`: `shownValue`/`isCorrected` für Chart, Tabelle und Tagesansicht; Badge „kalibriert“ an korrigierten Zeilen; Status aus dem angezeigten Wert.
  - `Dashboard.tsx`: `api.overview(selectedId, calibrated)` (Flag in die Dependencies), `shownValue` für Verlaufs-Chart und „Letzte Messungen“; Parameter-Kacheln und Vorschläge kommen bereits korrigiert vom Server.
  - `Dosing.tsx`: `api.overview(selectedId, calibrated)`; kurzer Hinweis im Seiten-Untertitel, wenn kalibriert.
  - `Settings.tsx`: Karte „Kalibrierung“ mit Segment Original/Kalibriert (speichert sofort per `updateSettings`) und Link zur Kalibrierungsseite.
- [ ] **Schritt 4: Verifizieren** – `npm run check`; `npm run dev`: Schalter umlegen, prüfen dass Übersicht, Messungen, Chart und Dosierungsvorschläge umschalten und außerhalb eines Fensters Originale bleiben; Einstellung neu laden → Vorauswahl stimmt.
- [ ] **Schritt 5: Commit** – `git commit -m "feat: globaler Kalibriert-Schalter fuer Ansichten und Dosierung"`

---

### Task 10: Abschluss

**Dateien:** `README.md` (kurzer Absatz), sonst nur Prüfung.

- [ ] **Schritt 1: README** – kurzer Absatz zur Kalibrierung (ICP importieren, Fenster anwenden, Schalter) unter den Messungen-Abschnitt der Beschreibung.
- [ ] **Schritt 2: Gesamtprüfung** – `npm run check` (Lint, Typecheck, Tests) → alles grün.
- [ ] **Schritt 3: Smoke-Test** – `npm run dev`; kompletter Durchlauf: manuelle Messung → ICP-Import am selben Tag → Abweichung sichtbar → Kalibrierung anwenden → Schalter umlegen → Dosierungsvorschlag basiert auf kalibriertem Wert → Fenster löschen → Originalwerte wieder sichtbar.
- [ ] **Schritt 4: Commit** – `git commit -m "docs: Kalibrierung im README beschreiben"`
