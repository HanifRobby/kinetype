import { apiRequest } from './client'
import type { AttemptSummary, ProfileSummary } from './types'

export function fetchProfile() {
  return apiRequest<ProfileSummary>('/api/me')
}

export function fetchAttempts(tag: string | null = null) {
  const query = tag ? `?${new URLSearchParams({ tag })}` : ''
  return apiRequest<AttemptSummary[]>(`/api/attempts${query}`)
}

export function fetchTrend() {
  return apiRequest<AttemptSummary[]>('/api/trend')
}

export function saveTags(attemptId: number, tags: string[]) {
  return apiRequest<{ tags: string[] }>(`/api/attempts/${attemptId}/tags`, {
    method: 'PUT',
    body: { tags },
  })
}
