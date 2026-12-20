import { useEffect, useRef, useState } from 'react'
import { useAquarium } from '../App'
import { api } from '../api'
import { type AmmoniaBasis, parseDecimal, splitTotalAmmonia } from '../lib/ammonia'
import { fmtNum } from '../lib/format'

type AdoptValues = { nh3: number; nh4: number }

export default function AmmoniaCalculator({
  initialOpen = false,
  onAdopt
}: {
  initialOpen?: boolean
  onAdopt: (values: AdoptValues) => void
}) {
  const { selectedId } = useAquarium()
  const [open, setOpen] = useState(initialOpen)
  const [total, setTotal] = useState('')
  const [basis, setBasis] = useState<AmmoniaBasis>('NH3')
  const [ph, setPh] = useState('8.2')
  const [temp, setTemp] = useState('25')
  const [sal, setSal] = useState('35')
  const loadedFor = useRef<number | null>(null)

  // pH, Temperatur und Salzgehalt aus der letzten Messung vorbelegen – einmal je Becken.
  useEffect(() => {
    if (!open || !selectedId || loadedFor.current === selectedId) return
    const id = selectedId
    loadedFor.current = id
    Promise.all(
      (['ph', 'temp', 'sal'] as const).map((key) => api.measurements(id, { parameter: key, limit: 1, medium: 'tank' }))
    )
      .then(([phList, tempList, salList]) => {
        // Zwischenzeitlich anderes Becken gewählt? Dann die späte Antwort verwerfen.
        if (loadedFor.current !== id) return
        if (phList[0]) setPh(String(phList[0].value))
        if (tempList[0]) setTemp(String(tempList[0].value))
        if (salList[0]) setSal(String(salList[0].value))
      })
      .catch(() => {
        // Vorbelegung ist nur Komfort – Fehler hier dürfen den Rechner nicht stören.
      })
  }, [open, selectedId])

  const totalNum = parseDecimal(total)
  const phNum = parseDecimal(ph)
  const tempNum = parseDecimal(temp)
  const salNum = parseDecimal(sal)
  const canCalc = total.trim() !== '' && totalNum >= 0 && [phNum, tempNum, salNum].every(Number.isFinite)
  const result = canCalc ? splitTotalAmmonia(totalNum, basis, phNum, tempNum, salNum) : null
  const round4 = (v: number) => Number(v.toFixed(4))

  return (
    <details
      className="card fold"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      style={{ marginBottom: 16 }}
    >
      <summary style={{ fontSize: 15 }}>NH₃/NH₄-Rechner (Salifert)</summary>
      <div className="card-sub" style={{ marginTop: 8 }}>
        Gesamtammoniak aus dem Test auf NH₃ und NH₄ aufteilen – pH, Temperatur und Salzgehalt bestimmen die Verteilung.
      </div>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="amm-total">Gesamtammoniak (mg/l)</label>
          <input
            id="amm-total"
            className="input"
            inputMode="decimal"
            placeholder="z. B. 0,25"
            value={total}
            onChange={(e) => setTotal(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="amm-basis">Skala des Tests</label>
          <select
            id="amm-basis"
            className="input"
            value={basis}
            onChange={(e) => setBasis(e.target.value as AmmoniaBasis)}
          >
            <option value="NH3">mg/L NH₃ (Standard)</option>
            <option value="NH3-N">mg/L NH₃-N</option>
            <option value="NH4">mg/L NH₄</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="amm-ph">pH</label>
          <input id="amm-ph" className="input" inputMode="decimal" value={ph} onChange={(e) => setPh(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="amm-temp">Temperatur (°C)</label>
          <input
            id="amm-temp"
            className="input"
            inputMode="decimal"
            value={temp}
            onChange={(e) => setTemp(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="amm-sal">Salinität (psu)</label>
          <input
            id="amm-sal"
            className="input"
            inputMode="decimal"
            value={sal}
            onChange={(e) => setSal(e.target.value)}
          />
        </div>
      </div>
      {result ? (
        <>
          <div className="callout ok" style={{ marginBottom: 12 }}>
            NH₃ (frei): <strong>{fmtNum(result.nh3, 4)} mg/l</strong> · NH₄⁺: {fmtNum(result.nh4, 4)} mg/l · NH₃-Anteil{' '}
            {fmtNum(result.fraction * 100, 1)} % (Molanteil)
          </div>
          <button
            type="button"
            className="btn primary"
            onClick={() => onAdopt({ nh3: round4(result.nh3), nh4: round4(result.nh4) })}
          >
            als Messwerte übernehmen
          </button>
        </>
      ) : (
        <div className="empty">Gesamtammoniak eingeben, um NH₃ und NH₄ zu berechnen.</div>
      )}
      <p className="muted" style={{ fontSize: 11, marginBottom: 0 }}>
        Salifert gibt nur die Summe NH₃ + NH₄ an. Die Aufteilung folgt dem Säure-Base-Gleichgewicht (Emerson et al.
        1975, Ionenstärke-Korrektur nach Khoo/Whitfield); giftig ist praktisch nur das freie NH₃.
      </p>
    </details>
  )
}
