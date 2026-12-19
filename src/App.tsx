import { createContext, useContext, useEffect, useState } from 'react'
import { Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import Dashboard from './pages/Dashboard'
import Measurements from './pages/Measurements'
import MeasurementForm from './pages/MeasurementForm'
import Dosing from './pages/Dosing'
import Settings from './pages/Settings'
import Salt from './pages/Salt'
import Todos from './pages/Todos'
import { api } from './api'
import type { Aquarium } from './types'

type AquaCtx = {
  aquariums: Aquarium[]
  selectedId: number | null
  select: (id: number) => void
  reload: () => Promise<void>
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

  async function reload() {
    const list = await api.aquariums()
    setAquariums(list)
    setSelectedId((cur) => cur ?? list[0]?.id ?? null)
  }

  useEffect(() => { reload() }, [])

  return (
    <Ctx.Provider value={{ aquariums, selectedId, select: setSelectedId, reload }}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/messungen" element={<Measurements />} />
          <Route path="/messung/neu" element={<MeasurementForm />} />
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