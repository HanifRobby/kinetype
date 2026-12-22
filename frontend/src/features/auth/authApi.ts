import { apiRequest } from '../../shared/api/client'
import type { LoginResult } from '../../shared/api/types'

type Credentials = {
  username: string
  password: string
  invite_code?: string
  consent?: boolean
}

export function login(credentials: Credentials) {
  return apiRequest<LoginResult>('/api/login', { method: 'POST', body: credentials })
}

export function register(credentials: Credentials) {
  return apiRequest<LoginResult>('/api/register', { method: 'POST', body: credentials })
}
