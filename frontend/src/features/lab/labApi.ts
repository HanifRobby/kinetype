import { apiRequest } from '../../shared/api/client'
import type { LabParameters, LabReplay } from '../../shared/api/types'

export function fetchLabDefaults() {
  return apiRequest<LabParameters>('/api/lab/defaults')
}

export function replayAttempts(parameters: LabParameters) {
  return apiRequest<LabReplay>('/api/lab/replay', { method: 'POST', body: parameters })
}
