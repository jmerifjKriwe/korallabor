import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api'
import { corridorStatus, fmtDate, fmtDateTime, fmtNum, statusLabel } from '../lib/format'
import type { Measurement, Parameter } from '../types'
import CorridorChart from './CorridorChart'

export default function ParameterModal({
  aquariumId,
  parameter,
  onClose
}: {
  aquariumId: number
  parameter: Parameter
  onClose: () => void
}) {
  const [rows, setRows] = useState<Measurement[]>([])
  const [rangeDays, setRangeDays] = useState(30)
  const [offsetDays, setOffsetDays] = useState(0)
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width: 640px)').matches)
  const modalRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 640px)')
    const onChange = () => setNarrow(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    api
      .measurements(aquariumId, { parameter: parameter.key, medium: 'tank' })
      .then(setRows)
      .catch(() => {})
  }, [aquariumId, parameter.key])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Klick außerhalb schließt – als Dokument-Listener, damit das Overlay kein
  // interaktives Element mit Rolle und Tastatur-Handler werden muss.
  // Tastatur-Nutzer schließen per Escape oder „Schließen".
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (modalRef.current && !modalRef.current.contains(e.target as Node)) onClose()
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [onClose])

  const points = useMemo(() => [...rows].reverse(), [rows])
  const newest = points[points.length - 1]
  const oldest = points[0]
  const spanDays =
    newest && oldest
      ? Math.floor((new Date(newest.measured_at).getTime() - new Date(oldest.measured_at).getTime()) / 864e5)
      : 0
  const maxOffset = Math.max(0, spanDays - Math.min(rangeDays, spanDays))

  const end = newest ? new Date(new Date(newest.measured_at).getTime() - offsetDays * 864e5) : null
  const start = end ? new Date(end.getTime() - rangeDays * 864e5) : null
  const visible =
    start && end
      ? points.filter((p) => {
          const t = new Date(p.measured_at).getTime()
          return t >= start.getTime() && t <= end.getTime()
        })
      : points

  function shift(delta: number) {
    setOffsetDays((o) => Math.min(maxOffset, Math.max(0, o + delta)))
  }

  const step = Math.max(1, Math.round(rangeDays / 2))
  const windowLabel = start && end ? `${fmtDate(start.toISOString())} – ${fmtDate(end.toISOString())}` : 'keine Daten'

  return (
    <div className="modal-overlay">
      <div className="modal" ref={modalRef} role="dialog" aria-modal="true" aria-label={parameter.label}>
        <div className="row">
          <h2 style={{ margin: 0 }}>
            {parameter.short} · {parameter.label}
          </h2>
          <span className="badge info">{parameter.unit || '–'}</span>
          <span className="spacer" />
          <button type="button" className="btn ghost small" onClick={onClose}>
            Schließen ✕
          </button>
        </div>
        <div className="card-sub" style={{ marginTop: 4 }}>
          {windowLabel} · Korridor {fmtNum(parameter.corridor_min)}–{fmtNum(parameter.corridor_max)} {parameter.unit}
          {parameter.optimal != null && <> · Optimal {fmtNum(parameter.optimal)}</>}
        </div>

        {parameter.computed && (
          <div className="callout" style={{ margin: '10px 0' }}>
            Berechnet aus der Messserie
            {parameter.last ? ` vom ${fmtDateTime(parameter.last.measured_at)}` : ''} – kein Laborwert.
          </div>
        )}
        {parameter.missing?.length ? (
          <div className="callout low" style={{ margin: '10px 0' }}>
            Für die Berechnung fehlen: {parameter.missing.join(', ')}.
          </div>
        ) : null}
        {parameter.source_url && (
          <p style={{ fontSize: 12, margin: '0 0 10px' }}>
            <a href={parameter.source_url} target="_blank" rel="noreferrer">
              Hintergründe in der Fauna-Marin-Wissensdatenbank
            </a>
          </p>
        )}

        {!(parameter.computed && rows.length === 0) && (
          <>
            <div className="row" style={{ margin: '10px 0' }}>
              <button
                type="button"
                className="btn small"
                onClick={() => shift(step)}
                disabled={offsetDays >= maxOffset}
              >
                ◀ älter
              </button>
              <button type="button" className="btn small" onClick={() => shift(-step)} disabled={offsetDays <= 0}>
                neuer ▶
              </button>
              <button
                type="button"
                className="btn small ghost"
                onClick={() => setOffsetDays(0)}
                disabled={offsetDays === 0}
              >
                Aktuell
              </button>
              <span className="spacer" />
              <div className="seg">
                {[7, 30, 90, 365].map((d) => (
                  <button
                    type="button"
                    key={d}
                    className={rangeDays === d ? 'on' : ''}
                    onClick={() => {
                      setRangeDays(d)
                      setOffsetDays(0)
                    }}
                  >
                    {d === 365 ? 'Alle' : `${d} T`}
                  </button>
                ))}
              </div>
            </div>

            <CorridorChart
              data={visible.map((m) => ({ measured_at: m.measured_at, value: m.value }))}
              min={parameter.corridor_min}
              max={parameter.corridor_max}
              acceptMin={parameter.acceptable_min}
              acceptMax={parameter.acceptable_max}
              optimal={parameter.optimal}
              unit={parameter.unit}
              height={narrow ? 190 : 300}
            />

            <div style={{ maxHeight: narrow ? 160 : 220, overflowY: 'auto', overflowX: 'auto', marginTop: 12 }}>
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Datum</th>
                    <th className="num">Wert</th>
                    <th>Status</th>
                    <th>Quelle</th>
                  </tr>
                </thead>
                <tbody>
                  {[...visible]
                    .reverse()
                    .slice(0, 50)
                    .map((m) => {
                      const st = corridorStatus(
                        m.value,
                        parameter.corridor_min,
                        parameter.corridor_max,
                        parameter.acceptable_min,
                        parameter.acceptable_max
                      )
                      return (
                        <tr key={m.id}>
                          <td className="muted">{fmtDateTime(m.measured_at)}</td>
                          <td className="num">
                            {fmtNum(m.value)} {parameter.unit}
                          </td>
                          <td>
                            <span className={'dot ' + st} /> <span className="muted">{statusLabel[st]}</span>
                          </td>
                          <td>
                            {m.source === 'lab' ? (
                              <span className="badge info">Labor</span>
                            ) : (
                              <span className="muted">manuell</span>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  {visible.length === 0 && (
                    <tr>
                      <td colSpan={4} className="muted">
                        Keine Werte im gewählten Fenster.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
