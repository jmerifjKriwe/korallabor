import type { Aquarium, DosingProduct, Measurement, Overview, Parameter, Suggestion } from './types'

async function req<T>(path: string, opts?: RequestInit): Promise<T> {
  const res = await fetch('/api' + path, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.error || res.statusText)
  }
  return res.json()
}

export const api = {
  aquariums: () => req<Aquarium[]>('/aquariums'),
  createAquarium: (body: { name: string; volume_liters: number }) => req<Aquarium>('/aquariums', { method: 'POST', body: JSON.stringify(body) }),
  updateAquarium: (id: number, body: Partial<Aquarium>) => req<Aquarium>(`/aquariums/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  overview: (id: number) => req<Overview>(`/aquariums/${id}/overview`),
  parameters: (id: number) => req<Parameter[]>(`/aquariums/${id}/parameters`),
  updateCorridor: (id: number, key: string, body: { corridor_min: number | null; corridor_max: number | null }) =>
    req(`/aquariums/${id}/parameters/${key}`, { method: 'PUT', body: JSON.stringify(body) }),
  measurements: (id: number, q: { parameter?: string; days?: number; limit?: number } = {}) => {
    const params = new URLSearchParams()
    if (q.parameter) params.set('parameter', q.parameter)
    if (q.days) params.set('days', String(q.days))
    if (q.limit) params.set('limit', String(q.limit))
    const qs = params.toString()
    return req<Measurement[]>(`/aquariums/${id}/measurements${qs ? '?' + qs : ''}`)
  },
  addMeasurement: (id: number, body: { measured_at?: string; note?: string; entries: { parameter_key: string; value: number }[] }) =>
    req<{ inserted: number }>(`/aquariums/${id}/measurements`, { method: 'POST', body: JSON.stringify(body) }),
  deleteMeasurement: (mid: number) => req(`/measurements/${mid}`, { method: 'DELETE' }),
  dosing: (id: number) => req<DosingProduct[]>(`/aquariums/${id}/dosing`),
  createProduct: (body: { aquarium_id: number; name: string; kind: string; daily_target_ml: number; links: { parameter_key: string; effect_per_ml: number }[] }) =>
    req<DosingProduct>('/dosing/products', { method: 'POST', body: JSON.stringify(body) }),
  updateProduct: (pid: number, body: Record<string, unknown>) => req<DosingProduct>(`/dosing/products/${pid}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteProduct: (pid: number) => req(`/dosing/products/${pid}`, { method: 'DELETE' }),
  addDosingEntry: (pid: number, body: { amount_ml: number }) => req(`/dosing/products/${pid}/entries`, { method: 'POST', body: JSON.stringify(body) }),
  applySuggestion: (pid: number, body: { daily_target_ml: number; pauseDays: number }) =>
    req<DosingProduct>(`/dosing/products/${pid}/apply-suggestion`, { method: 'POST', body: JSON.stringify(body) }),
  suggestions: (id: number) => req<Suggestion[]>(`/aquariums/${id}/suggestions`),
}