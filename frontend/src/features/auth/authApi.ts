import { apiRequest } from '../../shared/api/client'
import type { LoginResult } from '../../shared/api/types'

type Credentials = {
  username: string
  password: string
  invite_code?: string
  consent_version?: string
}

export function login(credentials: Credentials) {
  return apiRequest<LoginResult>('/api/login', { method: 'POST', body: credentials })
}

export function register(credentials: Credentials) {
  return apiRequest<LoginResult>('/api/register', { method: 'POST', body: credentials })
}

export function agreeToStoredData(consentVersion: string) {
  return apiRequest<void>('/api/consent', {
    method: 'POST',
    body: { consent_version: consentVersion },
  })
}
