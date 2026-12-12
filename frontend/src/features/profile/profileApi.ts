import { apiRequest } from '../../shared/api/client'
import type { AttemptSummary, ProfileSummary } from '../../shared/api/types'

export function fetchProfile() {
  return apiRequest<ProfileSummary>('/api/me')
}

export function fetchAttempts() {
  return apiRequest<AttemptSummary[]>('/api/attempts')
}
