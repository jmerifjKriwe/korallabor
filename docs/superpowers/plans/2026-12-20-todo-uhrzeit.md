# Fälligkeits-Uhrzeit für Aufgaben – Umsetzungsplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aufgaben können optional eine Fälligkeits-Uhrzeit tragen; ohne Uhrzeit gilt der globale Standard (12:00, in den Einstellungen änderbar), und die Push-Erinnerung folgt Datum plus Uhrzeit.

**Architecture:** `next_due_at` bleibt ein Kalendertag, die Uhrzeit liegt daneben in `todos.due_time` (`HH:MM`, NULL = Standard). Ein globaler Schlüssel `todo_due_time` in einer neuen `settings`-Tabelle hält den Standard; alle Zeitvergleiche laufen in der Zeitzone des Servers über sortierbare `YYYY-MM-DDTHH:MM`-Strings.

**Tech Stack:** Node.js 24 (`node:sqlite`, `node:test`), Express 5, React 19, TypeScript, Vite, Biome.

**Spec:** Im Chat abgestimmtes Kurz-Design vom 2026-12-20 – Uhrzeit optional, Standard 12:00 global überschreibbar, Server-Zeitzone ist Referenz, 15-Minuten-Takt bleibt.

## Global Constraints

- Keine neuen Abhängigkeiten (weder runtime noch dev).
- Deutsch für UI-Texte, Kommentare und Commit-Messages (Projektkonvention).
- Biome-Stil: 2 Leerzeichen, keine Semikolons, einfache Anführungszeichen, JSX-Attribute doppelt.
- Uhrzeiten sind `HH:MM` (24 h) in der Zeitzone des Servers; der Browser zeigt sie nur an.
- Standard-Uhrzeit ist `12:00`, global gespeichert unter `todo_due_time`.
- Die „heute“-Logik wird von UTC auf serverlokale Zeit umgestellt – Verhalten ändert sich nur rund um Mitternacht.
- Der 15-Minuten-Takt des Reminder-Schedulers bleibt; keine minutengenaue Zustellung.
- Nach jedem Task: `npm test` grün; am Ende `npm run check`.
- Arbeit auf Branch `feat/todo-uhrzeit`, Integration per PR (`main` ist per Ruleset geschützt).

## Review Focus

1. **Server- vs. Browser-Zeitzone** – Formular und Anzeige laufen im Browser, Erinnerungen in Server-Zeit; weicht die Browser-Zone ab, zeigt das Formular eine andere „jetzt“-Zeit, als der Server erinnert. Erwartung: Die eingetragene Uhrzeit gilt so, wie der Server sie liest. Pin: `todoDueNow` testet mit lokal konstruierten `Date`-Objekten (`new Date(2026, 11, 20, 11, 59)`), also zonenunabhängig konsistent (Task 2).
2. **Tagesgrenze** – Eine gestern fällige Aufgabe muss auch heute erinnert werden, nicht erst wieder zur Uhrzeit. Pin: `todoDueNow({ next_due_at: '2026-12-19', due_time: '20:00' }, '12:00', new Date(2026, 11, 20, 11, 59))` ist `true` (Task 2).
3. **NULL-Uhrzeit und geänderter Standard** – Bestehende Aufgaben ohne Uhrzeit folgen dem jeweils aktuellen Standard; ein später geänderter Standard verschiebt sie mit. Pin: `effectiveTime(null, '08:00') === '08:00'` (Task 2).
4. **Ungültige Zeitformate** – `9:30`, `24:00`, `12:00:00` dürfen weder gespeichert noch als gültig durchgehen. Pin: `validTime`-Test (Task 1); 400-Pfad in POST/PUT prüfen (Task 2, Review).
5. **Reminder verliert Aufgaben ohne Uhrzeit** – Der neue JS-Filter muss `due_time = NULL` durchlassen und die done/completed/archived-Bedingungen unverändert in SQL lassen. Pin: `todoDueNow` mit `due_time: null` ist fällig (Task 2); SQL-Filter unverändert (Review in Task 3).

---

### Task 1: Zeit-Helfer für Server

**Files:**

- Create: `server/clock.js`
- Test: `server/clock.test.js`

**Interfaces:**

- Produces: `validTime(value: unknown): boolean` · `localDay(d?: Date): string` · `localTime(d?: Date): string`

- [ ] **Step 1: Arbeitsbranch anlegen und Plan committen**

```bash
git switch -c feat/todo-uhrzeit
git add docs/superpowers/plans/2026-12-20-todo-uhrzeit.md
git commit -m "docs: Umsetzungsplan für Fälligkeits-Uhrzeit"
```

- [ ] **Step 2: Failing Test schreiben**

`server/clock.test.js`:

```js
import assert from 'node:assert/strict'
import test from 'node:test'
import { localDay, localTime, validTime } from './clock.js'

test('validTime akzeptiert nur HH:MM mit führender Null', () => {
  assert.equal(validTime('00:00'), true)
  assert.equal(validTime('12:00'), true)
  assert.equal(validTime('23:59'), true)
  assert.equal(validTime('9:30'), false)
  assert.equal(validTime('24:00'), false)
  assert.equal(validTime('12:00:00'), false)
  assert.equal(validTime(''), false)
  assert.equal(validTime(null), false)
})

test('localDay und localTime nutzen lokale Komponenten', () => {
  const d = new Date(2026, 11, 20, 8, 5)
  assert.equal(localDay(d), '2026-12-20')
  assert.equal(localTime(d), '08:05')
})
```

- [ ] **Step 3: Test laufen lassen, Fehlschlag prüfen**

Run: `node --test server/clock.test.js`
Expected: FAIL – `Cannot find module '.../server/clock.js'`

- [ ] **Step 4: `server/clock.js` implementieren**

```js
const pad = (n) => String(n).padStart(2, '0')

export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

export const validTime = (value) => typeof value === 'string' && TIME_RE.test(value)

// Kalendertag und Uhrzeit in der Zeitzone des Servers - Referenz für Fälligkeiten.
export const localDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export const localTime = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`
```

- [ ] **Step 5: Test laufen lassen, Erfolg prüfen**

Run: `node --test server/clock.test.js`
Expected: PASS (2 Tests)

- [ ] **Step 6: Commit**

```bash
git add server/clock.js server/clock.test.js
git commit -m "feat: Zeit-Helfer für serverlokale Fälligkeiten"
```

---

### Task 2: Uhrzeit am Todo, globale Einstellung und API

**Files:**

- Modify: `server/db.js` (Migration)
- Create: `server/settings.js`
- Modify: `server/todos.js` (Helfer)
- Modify: `server/todos.test.js`
- Modify: `server/index.js` (Imports, `todayStr`, Settings-Routen, Todo-Routen)

**Interfaces:**

- Consumes: `validTime`, `localDay`, `localTime` aus Task 1
- Produces:
  - `server/todos.js`: `effectiveTime(dueTime: string | null, defaultTime: string): string` · `todoDueNow(todo: { next_due_at: string; due_time: string | null }, defaultTime: string, now?: Date): boolean`
  - `server/settings.js`: `TODO_DUE_TIME: string` · `todoDueTimeDefault(): string` · `setSetting(key: string, value: string): void`
  - API: `GET /api/settings` und `PUT /api/settings` → `{ todo_due_time: string }`; Todo-Payloads akzeptieren `due_time?: string | null`; jede Todo-Antwort enthält `due_time: string | null` und `due_time_effective: string`

- [ ] **Step 1: Failing Tests in `server/todos.test.js` ergänzen**

Importzeile ersetzen:

```js
import { addInterval, completeTodo, daysUntil, effectiveTime, nextFixedDue, todoDueNow, todoStatus } from './todos.js'
```

Am Dateiende anhängen:

```js
test('effectiveTime fällt auf den Standard zurück', () => {
  assert.equal(effectiveTime(null, '12:00'), '12:00')
  assert.equal(effectiveTime('20:00', '12:00'), '20:00')
  assert.equal(effectiveTime(null, '08:00'), '08:00')
})

test('todoDueNow vergleicht Datum und Uhrzeit in lokaler Zeit', () => {
  const vorher = new Date(2026, 11, 20, 11, 59)
  const punkt = new Date(2026, 11, 20, 12, 0)
  assert.equal(todoDueNow({ next_due_at: '2026-12-20', due_time: '12:00' }, '12:00', vorher), false)
  assert.equal(todoDueNow({ next_due_at: '2026-12-20', due_time: '12:00' }, '12:00', punkt), true)
  assert.equal(todoDueNow({ next_due_at: '2026-12-20', due_time: null }, '12:00', punkt), true)
  assert.equal(todoDueNow({ next_due_at: '2026-12-19', due_time: '20:00' }, '12:00', vorher), true)
  assert.equal(todoDueNow({ next_due_at: '2026-12-21', due_time: null }, '12:00', vorher), false)
})
```

- [ ] **Step 2: Tests laufen lassen, Fehlschlag prüfen**

Run: `node --test server/todos.test.js`
Expected: FAIL – `The requested module './todos.js' does not provide an export named 'effectiveTime'`

- [ ] **Step 3: Helfer in `server/todos.js` implementieren**

Import am Dateianfang:

```js
import { localDay, localTime } from './clock.js'
```

Nach `todoStatus` einfügen:

```js
export const effectiveTime = (dueTime, defaultTime) => dueTime || defaultTime

const dueStamp = (day, time) => `${day}T${time}`

// Fällig, sobald Datum + Uhrzeit erreicht sind - Vergleich über sortierbare Strings.
export function todoDueNow({ next_due_at, due_time }, defaultTime, now = new Date()) {
  return dueStamp(next_due_at, effectiveTime(due_time, defaultTime)) <= dueStamp(localDay(now), localTime(now))
}
```

- [ ] **Step 4: Tests laufen lassen, Erfolg prüfen**

Run: `node --test server/todos.test.js`
Expected: PASS (alle bisherigen und die 2 neuen Tests)

- [ ] **Step 5: Migration in `server/db.js`**

Im `addColumn`-Block nach `addColumn('dosing_products', 'auto_plan', ...)` einfügen:

```js
addColumn('todos', 'due_time', 'TEXT')
db.exec(`CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
)`)
```

- [ ] **Step 6: `server/settings.js` anlegen**

```js
import { db } from './db.js'

export const TODO_DUE_TIME = 'todo_due_time'
export const TODO_DUE_TIME_DEFAULT = '12:00'

export function getSetting(key, fallback = null) {
  return db.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value ?? fallback
}

export function setSetting(key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(
    key,
    value
  )
}

export const todoDueTimeDefault = () => getSetting(TODO_DUE_TIME, TODO_DUE_TIME_DEFAULT)
```

- [ ] **Step 7: `server/index.js` – Imports und lokale Tageslogik**

Imports ergänzen (alphabetisch einsortiert):

```js
import { localDay, validTime } from './clock.js'
import { setSetting, TODO_DUE_TIME, todoDueTimeDefault } from './settings.js'
import { completeTodo, daysUntil, effectiveTime, RHYTHMS, todoStatus } from './todos.js'
```

Zeile 20 ersetzen:

```js
const todayStr = () => localDay()
```

`nowIso` bleibt UTC – Zeitstempel sind Zeitpunkte, keine Kalendertage.

- [ ] **Step 8: Settings-Routen in `server/index.js`**

Nach `app.delete('/api/salts/:id', ...)` und vor `// ---- Aufgaben ----` einfügen:

```js
app.get('/api/settings', (req, res) => {
  res.json({ todo_due_time: todoDueTimeDefault() })
})

app.put('/api/settings', (req, res) => {
  const { todo_due_time } = req.body || {}
  if (todo_due_time != null && !validTime(todo_due_time)) {
    return res.status(400).json({ error: 'Ungültige Uhrzeit (HH:MM)' })
  }
  if (todo_due_time != null) setSetting(TODO_DUE_TIME, todo_due_time)
  res.json({ todo_due_time: todoDueTimeDefault() })
})
```

- [ ] **Step 9: Todo-Routen um `due_time` erweitern**

`serializeTodo` ersetzen:

```js
function serializeTodo(t, today = todayStr()) {
  return {
    ...t,
    due_time_effective: effectiveTime(t.due_time, todoDueTimeDefault()),
    status: todoStatus(t.next_due_at, today),
    days_until: daysUntil(t.next_due_at, today)
  }
}
```

GET-Liste – Sortierung nach Uhrzeit, mit Standard als Ersatzwert:

```js
  res.json(
    db
      .prepare('SELECT * FROM todos WHERE aquarium_id = ? ORDER BY next_due_at, COALESCE(due_time, ?), id')
      .all(aq.id, todoDueTimeDefault())
      .map((t) => serializeTodo(t, today))
  )
```

POST `/api/aquariums/:id/todos` – `due_time` lesen, validieren, speichern:

```js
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
```

PUT `/api/todos/:id` – `undefined` lässt die Uhrzeit unverändert, `null`/leer löscht sie:

```js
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
```

`POST /api/todos/:id/complete` bleibt unverändert – `completeTodo` rechnet nur das Datum, die Uhrzeit bleibt an der Aufgabe.

- [ ] **Step 10: Tests und Lint**

Run: `npm test && npx biome check server`
Expected: alle Tests PASS, Biome ohne Findings

- [ ] **Step 11: Commit**

```bash
git add server/db.js server/settings.js server/todos.js server/todos.test.js server/index.js
git commit -m "feat: Fälligkeits-Uhrzeit am Todo und globale Standard-Einstellung"
```

---

### Task 3: Erinnerungen mit Uhrzeit

**Files:**

- Modify: `server/reminders.js`
- Modify: `README.md` (Abschnitt PWA & Benachrichtigungen)

**Interfaces:**

- Consumes: `todoDueNow` (Task 2), `todoDueTimeDefault` (Task 2), `localDay` (Task 1)

- [ ] **Step 1: `dueTodos` auf Datum plus Uhrzeit umstellen**

Imports am Dateianfang:

```js
import { localDay } from './clock.js'
import { db } from './db.js'
import { sendPush } from './push.js'
import { measurementBody, measurementDue } from './reminder-logic.js'
import { todoDueTimeDefault } from './settings.js'
import { todoDueNow } from './todos.js'
```

Kommentar über `dueTodos` anpassen: „Fälligkeit (Tag + optionale Uhrzeit)“ statt nur Fälligkeit.

Funktion ersetzen:

```js
export function dueTodos(now = new Date()) {
  const table = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'todos'").get()
  if (!table) return []
  const columns = db
    .prepare('PRAGMA table_info(todos)')
    .all()
    .map((c) => c.name)
  if (!columns.includes('next_due_at') || !columns.includes('title')) return []
  const filters = ['next_due_at IS NOT NULL']
  if (columns.includes('done')) filters.push('(done IS NULL OR done = 0)')
  if (columns.includes('completed_at')) filters.push('completed_at IS NULL')
  if (columns.includes('archived')) filters.push('(archived IS NULL OR archived = 0)')
  const defaultTime = todoDueTimeDefault()
  return db
    .prepare(`SELECT * FROM todos WHERE ${filters.join(' AND ')}`)
    .all()
    .filter((t) => todoDueNow(t, defaultTime, now))
}
```

- [ ] **Step 2: Push-Log-Tag auf lokalen Tag umstellen**

In `runReminders` die erste Zeile ersetzen:

```js
  const day = localDay(now)
```

- [ ] **Step 3: README präzisieren**

In `README.md` (Abschnitt „PWA & Benachrichtigungen“) den veralteten Satz „Der Server prüft alle 15 Minuten fällige Mess-Erinnerungen und – sobald es das Todo-Feature gibt – fällige Todos.“ ersetzen durch:

```
Test). Der Server prüft alle 15 Minuten fällige Mess-Erinnerungen und Aufgaben –
Aufgaben werden zur eingestellten Uhrzeit erinnert (Standard 12:00, in den
Einstellungen änderbar).
```

Der folgende VAPID-Satz bleibt unverändert.

- [ ] **Step 4: Tests und Lint**

Run: `npm test && npx biome check server`
Expected: alle Tests PASS, Biome ohne Findings

- [ ] **Step 5: Commit**

```bash
git add server/reminders.js README.md
git commit -m "feat: Erinnerungen beachten die Fälligkeits-Uhrzeit"
```

---

### Task 4: Frontend – Formular, Anzeige und Einstellungen

**Files:**

- Modify: `src/types.ts`
- Modify: `src/api.ts`
- Modify: `src/lib/format.ts`
- Modify: `src/pages/Todos.tsx`
- Modify: `src/pages/Settings.tsx`

**Interfaces:**

- Consumes: API aus Task 2 – `GET/PUT /api/settings`, `due_time` in Todo-Payloads, `due_time_effective` in Todo-Antworten
- Produces: `AppSettings = { todo_due_time: string }` in `src/types.ts`

- [ ] **Step 1: Typen erweitern (`src/types.ts`)**

Bei `Todo` nach `next_due_at: string` einfügen:

```ts
  due_time: string | null
  due_time_effective: string
```

Am Dateiende ergänzen:

```ts
export type AppSettings = {
  todo_due_time: string
}
```

- [ ] **Step 2: API-Client erweitern (`src/api.ts`)**

`AppSettings` in den Type-Import aufnehmen. Im `api`-Objekt vor den Aquarium-Methoden:

```ts
  settings: () => req<AppSettings>('/settings'),
  updateSettings: (body: Partial<AppSettings>) =>
    req<AppSettings>('/settings', { method: 'PUT', body: JSON.stringify(body) }),
```

`createTodo`-Body um `due_time?: string | null` erweitern und `updateTodo`-Pick um `'due_time'`:

```ts
  createTodo: (
    id: number,
    body: {
      title: string
      note?: string
      rhythm: TodoRhythm
      mode: TodoMode
      next_due_at?: string
      anchor_at?: string
      due_time?: string | null
    }
  ) => req<Todo>(`/aquariums/${id}/todos`, { method: 'POST', body: JSON.stringify(body) }),
  updateTodo: (
    tid: number,
    body: Partial<Pick<Todo, 'title' | 'note' | 'rhythm' | 'mode' | 'next_due_at' | 'anchor_at' | 'due_time'>>
  ) => req<Todo>(`/todos/${tid}`, { method: 'PUT', body: JSON.stringify(body) }),
```

- [ ] **Step 3: `dayStr` auf lokale Zeit umstellen (`src/lib/format.ts`)**

```ts
export const dayStr = (d = new Date()) => {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
```

- [ ] **Step 4: Aufgaben-Seite (`src/pages/Todos.tsx`)**

Neue States nach `dueAt`:

```ts
  const [dueTime, setDueTime] = useState('')
  const [defaultTime, setDefaultTime] = useState('12:00')
```

Neuer Effekt nach dem bestehenden Lade-Effekt:

```ts
  useEffect(() => {
    api
      .settings()
      .then((s) => setDefaultTime(s.todo_due_time))
      .catch(() => {})
  }, [])
```

`resetForm`: `setDueTime('')` ergänzen. `startEdit`: `setDueTime(t.due_time ?? '')` ergänzen.

Im `save`-Payload:

```ts
      const base = {
        title: title.trim(),
        rhythm,
        mode,
        next_due_at: dueAt,
        due_time: dueTime || null,
        anchor_at: mode === 'fixed' ? dueAt : undefined
      }
```

Nach dem Datums-Feld ein Zeitfeld einfügen:

```tsx
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="todo-due-time">Uhrzeit (optional)</label>
            <input
              id="todo-due-time"
              type="time"
              className="input"
              value={dueTime}
              onChange={(e) => setDueTime(e.target.value)}
            />
            <span className="hint">Leer = Standard ({defaultTime}).</span>
          </div>
```

Anzeige in der Liste ersetzen:

```tsx
                    <span className="muted" style={{ fontSize: 12 }}>
                      Termin {fmtDay(t.next_due_at)} · {t.due_time_effective}
                    </span>
```

- [ ] **Step 5: Einstellungen (`src/pages/Settings.tsx`)**

Neuer State neben den anderen:

```ts
  const [todoDueTime, setTodoDueTime] = useState('12:00')
```

Neuer Effekt (unabhängig vom gewählten Aquarium, neben dem Push-Effekt):

```ts
  useEffect(() => {
    api
      .settings()
      .then((s) => setTodoDueTime(s.todo_due_time))
      .catch(() => {})
  }, [])
```

Neuer Handler neben `saveAquarium`:

```ts
  async function saveTodoDueTime(e: React.FormEvent) {
    e.preventDefault()
    try {
      const s = await api.updateSettings({ todo_due_time: todoDueTime })
      setTodoDueTime(s.todo_due_time)
      flash('Standard-Uhrzeit gespeichert.')
    } catch (err: any) {
      setError(err.message)
    }
  }
```

Neue globale Karte vor der Karte „Daten“:

```tsx
        <form className="card" onSubmit={saveTodoDueTime}>
          <h2>Aufgaben</h2>
          <div className="card-sub">
            Gilt global für alle Aquarien – Aufgaben ohne eigene Uhrzeit erinnern zu dieser Zeit.
          </div>
          <div className="field">
            <label htmlFor="todo-default-time">Standard-Uhrzeit</label>
            <input
              id="todo-default-time"
              type="time"
              className="input"
              value={todoDueTime}
              onChange={(e) => setTodoDueTime(e.target.value)}
            />
          </div>
          <button className="btn primary" type="submit">
            Speichern
          </button>
        </form>
```

- [ ] **Step 6: Frontend prüfen**

Run: `npm run typecheck && npm run lint && npm run build && npm test`
Expected: alle Befehle erfolgreich

- [ ] **Step 7: Commit**

```bash
git add src/types.ts src/api.ts src/lib/format.ts src/pages/Todos.tsx src/pages/Settings.tsx
git commit -m "feat: Uhrzeit im Aufgaben-Formular, Liste und Einstellungen"
```

---

### Task 5: Gesamtprüfung, Smoke-Test und PR

**Files:** keine (nur Verifikation)

- [ ] **Step 1: Vollen Check laufen lassen**

Run: `npm run check`
Expected: Biome, Typecheck und alle Tests grün

- [ ] **Step 2: Manueller Smoke-Test**

Run: `npm run dev`

- Aufgaben-Seite: Aufgabe mit heutigem Datum und Uhrzeit 5 Minuten vor jetzt anlegen → Liste zeigt `Termin <heute> · <Uhrzeit>`.
- Aufgabe ohne Uhrzeit anlegen → Liste zeigt den Standard (12:00).
- Einstellungen → „Aufgaben“ → Standard auf 08:30 ändern → Formular-Hinweis und Liste folgen; danach zurück auf 12:00.
- Push (falls aktiviert): Aufgabe auf heute mit Uhrzeit vor jetzt setzen → Benachrichtigung kommt spätestens beim nächsten 15-Minuten-Lauf.

- [ ] **Step 3: Branch pushen und PR öffnen**

```bash
git push -u origin feat/todo-uhrzeit
gh pr create --title "feat: Fälligkeits-Uhrzeit für Aufgaben" --body "Uhrzeit optional an der Fälligkeit, globaler Standard (12:00) in den Einstellungen überschreibbar, Push-Erinnerung folgt Datum + Uhrzeit. Details: docs/superpowers/plans/2026-12-20-todo-uhrzeit.md"
```

Expected: PR-URL von `gh` ausgegeben
