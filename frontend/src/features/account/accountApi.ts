import { apiRequest } from '../../shared/api/client'

export function deleteAccount(password: string) {
  return apiRequest<void>('/api/account/delete', { method: 'POST', body: { password } })
}
