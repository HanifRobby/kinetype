import { apiRequest } from '../../shared/api/client'

export function deleteAccount(password: string) {
  return apiRequest<void>('/api/account/delete', { method: 'POST', body: { password } })
}

export function changePassword(currentPassword: string, newPassword: string) {
  return apiRequest<void>('/api/account/password', {
    method: 'POST',
    body: { current_password: currentPassword, new_password: newPassword },
  })
}
