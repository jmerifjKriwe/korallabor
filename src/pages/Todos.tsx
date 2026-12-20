import { useCallback, useEffect, useState } from 'react'
import { useAquarium } from '../App'
import { api } from '../api'
import { dayStr, fmtDay, fmtDaysUntil } from '../lib/format'
import { lastDoneText, modeHint, rhythmLabel, todoColor, todoTone } from '../lib/todos'
import type { Todo, TodoMode, TodoRhythm } from '../types'

const RHYTHMS: TodoRhythm[] = ['daily', 'weekly', 'biweekly', 'monthly']

export default function Todos() {
  const { selectedId, refreshTodos } = useAquarium()
  const [todos, setTodos] = useState<Todo[]>([])
  const [error, setError] = useState('')
  const [title, setTitle] = useState('')
  const [rhythm, setRhythm] = useState<TodoRhythm>('weekly')
  const [mode, setMode] = useState<TodoMode>('interval')
  const [dueAt, setDueAt] = useState(dayStr())
  const [dueTime, setDueTime] = useState('')
  const [defaultTime, setDefaultTime] = useState('')
  const [note, setNote] = useState('')
  const [editingId, setEditingId] = useState<number | null>(null)

  const load = useCallback(async () => {
    if (!selectedId) return
    try {
      setTodos(await api.todos(selectedId))
      setError('')
    } catch (e: any) {
      setError(e.message)
    }
  }, [selectedId])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    api
      .settings()
      .then((s) => setDefaultTime(s.todo_due_time))
      .catch(() => {})
  }, [])

  function resetForm() {
    setTitle('')
    setRhythm('weekly')
    setMode('interval')
    setDueAt(dayStr())
    setDueTime('')
    setNote('')
    setEditingId(null)
  }

  function startEdit(t: Todo) {
    setEditingId(t.id)
    setTitle(t.title)
    setRhythm(t.rhythm)
    setMode(t.mode)
    setDueAt(t.next_due_at)
    setDueTime(t.due_time ?? '')
    setNote(t.note ?? '')
  }

  async function save(ev: React.FormEvent) {
    ev.preventDefault()
    if (!selectedId || !title.trim()) return
    try {
      const base = {
        title: title.trim(),
        rhythm,
        mode,
        next_due_at: dueAt,
        due_time: dueTime || null,
        anchor_at: mode === 'fixed' ? dueAt : undefined
      }
      if (editingId == null) {
        await api.createTodo(selectedId, { ...base, note: note.trim() || undefined })
      } else {
        await api.updateTodo(editingId, { ...base, note: note.trim() || null })
      }
      resetForm()
      await load()
      await refreshTodos()
    } catch (e: any) {
      setError(e.message)
    }
  }

  async function complete(t: Todo) {
    try {
      await api.completeTodo(t.id)
      await load()
      await refreshTodos()
    } catch (e: any) {
      setError(e.message)
    }
  }

  async function remove(t: Todo) {
    try {
      await api.deleteTodo(t.id)
      if (editingId === t.id) resetForm()
      await load()
      await refreshTodos()
    } catch (e: any) {
      setError(e.message)
    }
  }

  const due = todos.filter((t) => t.status === 'due')
  const overdue = todos.filter((t) => t.status === 'overdue')
  const pending = todos.filter((t) => t.status === 'pending')
  const ordered = [...overdue, ...due, ...pending]

  return (
    <>
      {error && <div className="error-banner">{error}</div>}

      <div className="page-head">
        <div>
          <h1>Aufgaben</h1>
          <div className="sub">wiederkehrende Arbeiten am Riff</div>
        </div>
        <div className="row">
          <span className={'badge ' + (overdue.length > 0 ? 'high' : 'ok')}>{overdue.length} überfällig</span>
          <span className={'badge ' + (due.length > 0 ? 'low' : 'ok')}>{due.length} heute fällig</span>
        </div>
      </div>

      {overdue.length > 0 && (
        <div className="callout high" style={{ marginBottom: 12 }}>
          {overdue.length} Aufgabe{overdue.length > 1 ? 'n' : ''} überfällig – {overdue.map((t) => t.title).join(', ')}
        </div>
      )}
      {due.length > 0 && (
        <div className="callout low" style={{ marginBottom: 12 }}>
          {due.length} Aufgabe{due.length > 1 ? 'n' : ''} heute fällig – {due.map((t) => t.title).join(', ')}
        </div>
      )}

      <div className="grid-dash">
        <div className="stack">
          {ordered.map((t) => (
            <div
              key={t.id}
              className="card"
              style={{ borderLeft: `4px solid ${todoColor(t.status)}`, paddingLeft: 16 }}
            >
              <div className="row" style={{ alignItems: 'flex-start' }}>
                <div style={{ minWidth: 0 }}>
                  <div className="row" style={{ gap: 8 }}>
                    <h3 style={{ margin: 0 }}>{t.title}</h3>
                    <span className="badge">{rhythmLabel[t.rhythm]}</span>
                    <span className="muted" style={{ fontSize: 12 }}>
                      {modeHint(t)}
                    </span>
                  </div>
                  <div className="row" style={{ marginTop: 8, gap: 12 }}>
                    <span className={'badge ' + todoTone(t.status)}>{fmtDaysUntil(t.days_until)}</span>
                    <span className="muted" style={{ fontSize: 12 }}>
                      Termin {fmtDay(t.next_due_at)} · {t.due_time_effective}
                    </span>
                    <span className="muted" style={{ fontSize: 12 }}>
                      {lastDoneText(t.last_done_at)}
                    </span>
                  </div>
                  {t.note && (
                    <div className="muted" style={{ marginTop: 8, fontSize: 13 }}>
                      {t.note}
                    </div>
                  )}
                </div>
                <span className="spacer" />
                <div className="row">
                  {t.status !== 'pending' && (
                    <button type="button" className="btn small" onClick={() => complete(t)}>
                      ✓ Erledigt
                    </button>
                  )}
                  <button type="button" className="btn small ghost" onClick={() => startEdit(t)}>
                    Bearbeiten
                  </button>
                  <button type="button" className="btn small ghost danger" onClick={() => remove(t)}>
                    Löschen
                  </button>
                </div>
              </div>
            </div>
          ))}
          {ordered.length === 0 && <div className="empty">Noch keine Aufgaben – rechts die erste anlegen.</div>}
        </div>

        <form className="card" onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2>{editingId == null ? 'Neue Aufgabe' : 'Aufgabe bearbeiten'}</h2>

          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="todo-title">Titel</label>
            <input
              id="todo-title"
              className="input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="z. B. Aktivkohle wechseln"
            />
          </div>

          <div className="field" style={{ marginBottom: 0 }}>
            <span className="caption">Rhythmus</span>
            <div className="chips">
              {RHYTHMS.map((r) => (
                <button
                  type="button"
                  key={r}
                  className={'chip' + (rhythm === r ? ' on' : '')}
                  onClick={() => setRhythm(r)}
                >
                  {rhythmLabel[r]}
                </button>
              ))}
            </div>
          </div>

          <div className="field" style={{ marginBottom: 0 }}>
            <span className="caption">Wiederholung</span>
            <div className="seg">
              <button type="button" className={mode === 'interval' ? 'on' : ''} onClick={() => setMode('interval')}>
                Ab Erledigung
              </button>
              <button type="button" className={mode === 'fixed' ? 'on' : ''} onClick={() => setMode('fixed')}>
                Fester Termin
              </button>
            </div>
            <span className="hint">Ab Erledigung: zählt ab dem Abhaken · Fester Termin: bleibt im Kalender</span>
          </div>

          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="todo-due">{mode === 'fixed' ? 'Erster Termin (Anker)' : 'Erste Fälligkeit'}</label>
            <input
              id="todo-due"
              type="date"
              className="input"
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
            />
          </div>

          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="todo-due-time">Uhrzeit (optional)</label>
            <input
              id="todo-due-time"
              type="time"
              className="input"
              value={dueTime}
              onChange={(e) => setDueTime(e.target.value)}
            />
            {defaultTime && <span className="hint">Leer = Standard ({defaultTime}).</span>}
          </div>

          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="todo-note">Notiz</label>
            <textarea
              id="todo-note"
              className="input"
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Hinweise zur Durchführung …"
            />
          </div>

          <div className="row">
            <button className="btn primary" type="submit" disabled={!title.trim()}>
              {editingId == null ? 'Aufgabe anlegen' : 'Speichern'}
            </button>
            {editingId != null && (
              <button type="button" className="btn ghost" onClick={resetForm}>
                Abbrechen
              </button>
            )}
          </div>
        </form>
      </div>
    </>
  )
}
