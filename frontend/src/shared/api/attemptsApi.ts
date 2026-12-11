import { apiRequest } from './client'
import type { AttemptResult } from './types'

export function fetchAttempt(attemptId: number) {
  return apiRequest<AttemptResult>(`/api/attempts/${attemptId}`)
}
