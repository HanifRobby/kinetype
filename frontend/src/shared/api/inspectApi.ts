import { apiRequest } from './client'
import type { Inspection, SampleSummary } from './types'

export type InspectionSource = 'attempt' | 'sample'

export function fetchInspection(source: InspectionSource, id: number) {
  return apiRequest<Inspection>(`/api/inspect/${source}s/${id}`)
}

export function fetchSamples() {
  return apiRequest<SampleSummary[]>('/api/inspect/samples')
}
