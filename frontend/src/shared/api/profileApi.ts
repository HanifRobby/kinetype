import { apiRequest } from './client'
import type { AttemptSummary, ProfileSummary } from './types'

export function fetchProfile() {
  return apiRequest<ProfileSummary>('/api/me')
}

export function fetchAttempts() {
  return apiRequest<AttemptSummary[]>('/api/attempts')
}
