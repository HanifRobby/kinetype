import { apiRequest } from '../../shared/api/client'
import type { AttemptResult, AttemptSummary, ProfileSummary } from '../../shared/api/types'

export function fetchProfile() {
  return apiRequest<ProfileSummary>('/api/me')
}

export function fetchAttempts() {
  return apiRequest<AttemptSummary[]>('/api/attempts')
}

export function fetchAttempt(attemptId: number) {
  return apiRequest<AttemptResult>(`/api/attempts/${attemptId}`)
}
