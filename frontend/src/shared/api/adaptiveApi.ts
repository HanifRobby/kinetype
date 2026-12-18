import { apiRequest } from './client'
import type { AdaptiveProfileState } from './types'

export function fetchAdaptiveState() {
  return apiRequest<AdaptiveProfileState>('/api/adaptive')
}

export function updateLearningSetting(learnFromVerified: boolean) {
  return apiRequest<AdaptiveProfileState>('/api/adaptive/setting', {
    method: 'PATCH',
    body: { learn_from_verified: learnFromVerified },
  })
}

export function resetToEnrollment() {
  return apiRequest<AdaptiveProfileState>('/api/adaptive/reset', {
    method: 'POST',
  })
}
