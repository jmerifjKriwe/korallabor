import type {
  AppSettings,
  Aquarium,
  CalibrationApplyResult,
  CalibrationMethodChoice,
  CalibrationPreview,
  CalibrationWindow,
  DosingProduct,
  LabParse,
  Measurement,
  Overview,
  Parameter,
  Salt,
  Suggestion,
  Todo,
  TodoMode,
  TodoRhythm,
  WaterChange
} from './types'

async function req<T>(path: string, opts?: RequestInit): Promise<T> {
  const res = await fetch('/api' + path, {
    headers: { 'Content-Type': 'application/json' },
    ...opts
  })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    if (body?.error) throw new Error(body.error)
    if (res.status === 404) throw new Error(`Nicht gefunden: /api${path} – läuft der Server in der aktuellen Version?`)
    throw new Error(`Serverfehler ${res.status} ${res.statusText} (/api${path})`)
  }
  return res.json()
}

export const api = {
  settings: () => req<AppSettings>('/settings'),
  updateSettings: (body: Partial<AppSettings>) =>
    req<AppSettings>('/settings', { method: 'PUT', body: JSON.stringify(body) }),
  aquariums: () => req<Aquarium[]>('/aquariums'),
  createAquarium: (body: { name: string; volume_liters: number; salt_id?: number | null; reminder_days?: number }) =>
    req<Aquarium>('/aquariums', { method: 'POST', body: JSON.stringify(body) }),
  updateAquarium: (id: number, body: Partial<Aquarium>) =>
    req<Aquarium>(`/aquariums/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  overview: (id: number, calibrated = false) =>
    req<Overview>(`/aquariums/${id}/overview${calibrated ? '?calibration=1' : ''}`),
  parameters: (id: number) => req<Parameter[]>(`/aquariums/${id}/parameters`),
  updateCorridor: (
    id: number,
    key: string,
    body: {
      corridor_min: number | null
      corridor_max: number | null
      acceptable_min?: number | null
      acceptable_max?: number | null
    }
  ) => req(`/aquariums/${id}/parameters/${key}`, { method: 'PUT', body: JSON.stringify(body) }),
  measurements: (
    id: number,
    q: { parameter?: string; days?: number; limit?: number; source?: string; medium?: string } = {}
  ) => {
    const params = new URLSearchParams()
    if (q.parameter) params.set('parameter', q.parameter)
    if (q.days) params.set('days', String(q.days))
    if (q.limit) params.set('limit', String(q.limit))
    if (q.source) params.set('source', q.source)
    if (q.medium) params.set('medium', q.medium)
    const qs = params.toString()
    return req<Measurement[]>(`/aquariums/${id}/measurements${qs ? '?' + qs : ''}`)
  },
  addMeasurement: (
    id: number,
    body: {
      measured_at?: string
      note?: string
      entries: { parameter_key: string; value: number }[]
      source?: string
      reference?: string
    }
  ) => req<{ inserted: number }>(`/aquariums/${id}/measurements`, { method: 'POST', body: JSON.stringify(body) }),
  deleteMeasurement: (mid: number) => req(`/measurements/${mid}`, { method: 'DELETE' }),
  parseLab: (text: string) => req<LabParse>('/lab/parse', { method: 'POST', body: JSON.stringify({ text }) }),
  labImport: (id: number, body: { text?: string; sample_number?: string; measured_at?: string; medium?: string }) =>
    req<{
      inserted: number
      entries: LabParse['entries']
      unknown: string[]
      compare?: { parameter_key: string; manual_value: number; manual_at: string; lab_value: number; diff: number }[]
    }>(`/aquariums/${id}/lab-import`, {
      method: 'POST',
      body: JSON.stringify(body)
    }),
  shareLab: (sample: string) =>
    req<
      LabParse & {
        meta: {
          kind: 'reef_icp' | 'osmosis'
          title: string
          sampleId: string | null
          analysisId: string | null
          location: string | null
          volumeLiters: number | null
          measuredAt: string | null
          analysisDate: string | null
        }
      }
    >(`/lab/share/${encodeURIComponent(sample)}`),
  dosing: (id: number) => req<DosingProduct[]>(`/aquariums/${id}/dosing`),
  createProduct: (body: {
    aquarium_id: number
    name: string
    kind: string
    daily_target_ml: number
    doses_per_day?: number
    auto_plan?: number
    links: { parameter_key: string; effect_per_ml: number }[]
  }) => req<DosingProduct>('/dosing/products', { method: 'POST', body: JSON.stringify(body) }),
  updateProduct: (pid: number, body: Record<string, unknown>) =>
    req<DosingProduct>(`/dosing/products/${pid}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteProduct: (pid: number) => req(`/dosing/products/${pid}`, { method: 'DELETE' }),
  addDosingEntry: (pid: number, body: { amount_ml: number }) =>
    req<{ id: number; deduplicated?: boolean }>(`/dosing/products/${pid}/entries`, {
      method: 'POST',
      body: JSON.stringify(body)
    }),
  deleteDosingEntry: (eid: number) => req(`/dosing/entries/${eid}`, { method: 'DELETE' }),
  applySuggestion: (pid: number, body: { daily_target_ml: number; pauseDays: number }) =>
    req<DosingProduct>(`/dosing/products/${pid}/apply-suggestion`, { method: 'POST', body: JSON.stringify(body) }),
  suggestions: (id: number, calibrated = false) =>
    req<Suggestion[]>(`/aquariums/${id}/suggestions${calibrated ? '?calibration=1' : ''}`),
  previewCsv: (id: number, text: string) =>
    req<{
      dryRun: true
      aquariumLabel: string | null
      rows: number
      values: number
      first: string | null
      last: string | null
      perParameter: Record<string, { count: number; min: number; max: number }>
      sample: { measured_at: string; values: Record<string, number> }[]
    }>(`/aquariums/${id}/import/csv`, { method: 'POST', body: JSON.stringify({ text, dryRun: true }) }),
  importCsv: (id: number, text: string) =>
    req<{ inserted: number; duplicates: number; rows: number; values: number }>(`/aquariums/${id}/import/csv`, {
      method: 'POST',
      body: JSON.stringify({ text })
    }),
  previewCalibration: (id: number, body: { period_from: string; period_to: string }) =>
    req<CalibrationPreview>(`/aquariums/${id}/calibration/preview`, { method: 'POST', body: JSON.stringify(body) }),
  applyCalibration: (
    id: number,
    body: {
      period_from: string
      period_to: string
      methods?: Record<string, CalibrationMethodChoice>
      overwrite?: boolean
    }
  ) => req<CalibrationApplyResult>(`/aquariums/${id}/calibrations`, { method: 'POST', body: JSON.stringify(body) }),
  calibrations: (id: number) => req<CalibrationWindow[]>(`/aquariums/${id}/calibrations`),
  deleteCalibration: (cid: number) =>
    req<{ deleted: number; cleared: number; recomputed: number }>(`/calibrations/${cid}`, { method: 'DELETE' }),
  reapplyCalibration: (cid: number) => req<{ corrected: number }>(`/calibrations/${cid}/reapply`, { method: 'POST' }),
  salts: () => req<Salt[]>('/salts'),
  createSalt: (body: { brand: string; name: string; factor?: number; note?: string }) =>
    req<Salt>('/salts', { method: 'POST', body: JSON.stringify(body) }),
  deleteSalt: (sid: number) => req(`/salts/${sid}`, { method: 'DELETE' }),
  waterChanges: (id: number) => req<WaterChange[]>(`/aquariums/${id}/water-changes`),
  addWaterChange: (
    id: number,
    body: {
      liters: number
      salt_id?: number | null
      salinity_before?: number | null
      salinity_after?: number | null
      note?: string
    }
  ) => req<WaterChange>(`/aquariums/${id}/water-changes`, { method: 'POST', body: JSON.stringify(body) }),
  deleteWaterChange: (wid: number) => req(`/water-changes/${wid}`, { method: 'DELETE' }),
  pushConfig: () => req<{ enabled: boolean; publicKey: string; topics: string[] }>('/push/config'),
  pushTopics: (endpoint: string) =>
    req<{ topics: string[] | null }>(`/push/topics?endpoint=${encodeURIComponent(endpoint)}`),
  pushSubscribe: (body: {
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } }
    topics: string[]
  }) => req<{ endpoint: string; topics: string[] }>('/push/subscribe', { method: 'POST', body: JSON.stringify(body) }),
  pushUnsubscribe: (endpoint: string) =>
    req<{ deleted: number }>('/push/unsubscribe', { method: 'POST', body: JSON.stringify({ endpoint }) }),
  pushSetTopics: (endpoint: string, topics: string[]) =>
    req<{ endpoint: string; topics: string[] }>('/push/topics', {
      method: 'PUT',
      body: JSON.stringify({ endpoint, topics })
    }),
  pushTest: (endpoint?: string) =>
    req<{ sent: number; removed: number }>('/push/test', { method: 'POST', body: JSON.stringify({ endpoint }) }),
  todos: (id: number) => req<Todo[]>(`/aquariums/${id}/todos`),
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
  completeTodo: (tid: number) => req<Todo>(`/todos/${tid}/complete`, { method: 'POST' }),
  deleteTodo: (tid: number) => req(`/todos/${tid}`, { method: 'DELETE' })
}
