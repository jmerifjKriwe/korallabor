import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { api } from './api'
import Layout from './components/Layout'
import Calibration from './pages/Calibration'
import Dashboard from './pages/Dashboard'
import Dosing from './pages/Dosing'
import MeasurementForm from './pages/MeasurementForm'
import Measurements from './pages/Measurements'
import Salt from './pages/Salt'
import Settings from './pages/Settings'
import Todos from './pages/Todos'
import type { Aquarium } from './types'

type AquaCtx = {
  aquariums: Aquarium[]
  selectedId: number | null
  select: (id: number) => void
  reload: () => Promise<void>
  todoSummary: { due: number; overdue: number }
  refreshTodos: () => Promise<void>
  calibrated: boolean
  setCalibrated: (v: boolean) => void
}

const Ctx = createContext<AquaCtx | null>(null)

export function useAquarium(): AquaCtx {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAquarium außerhalb des Providers')
  return v
}

export default function App() {
  const [aquariums, setAquariums] = useState<Aquarium[]>([])
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [todoSummary, setTodoSummary] = useState({ due: 0, overdue: 0 })
  const [calibrated, setCalibrated] = useState(false)
  const location = useLocation()

  const refreshTodos = useCallback(async () => {
    if (!selectedId) {
      setTodoSummary({ due: 0, overdue: 0 })
      return
    }
    try {
      const list = await api.todos(selectedId)
      setTodoSummary({
        due: list.filter((t) => t.status === 'due').length,
        overdue: list.filter((t) => t.status === 'overdue').length
      })
    } catch {
      // Das Badge ist nur eine Ergänzung - Fehler dürfen die App hier nicht stören.
    }
  }, [selectedId])

  const reload = useCallback(async () => {
    const list = await api.aquariums()
    setAquariums(list)
    setSelectedId((cur) => cur ?? list[0]?.id ?? null)
  }, [])

  useEffect(() => {
    reload()
  }, [reload])
  useEffect(() => {
    api
      .settings()
      .then((s) => setCalibrated(s.calibration_default === 'calibrated'))
      .catch(() => {})
  }, [])
  useEffect(() => {
    refreshTodos()
  }, [refreshTodos])

  return (
    <Ctx.Provider
      value={{
        aquariums,
        selectedId,
        select: setSelectedId,
        reload,
        todoSummary,
        refreshTodos,
        calibrated,
        setCalibrated
      }}
    >
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/messungen" element={<Measurements />} />
          <Route path="/kalibrierung" element={<Calibration />} />
          <Route path="/messung/neu" element={<MeasurementForm key={location.key} />} />
          <Route path="/dosierung" element={<Dosing />} />
          <Route path="/salz" element={<Salt />} />
          <Route path="/aufgaben" element={<Todos />} />
          <Route path="/einstellungen" element={<Settings />} />
          <Route path="*" element={<Dashboard />} />
        </Route>
      </Routes>
    </Ctx.Provider>
  )
}
