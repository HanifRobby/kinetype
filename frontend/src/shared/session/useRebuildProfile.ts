import { useCallback } from 'react'
import { useNavigate } from 'react-router'
import { apiRequest } from '../api/client'
import { useSession } from './useSession'

export function useRebuildProfile() {
  const { refresh } = useSession()
  const navigate = useNavigate()

  return useCallback(async () => {
    await apiRequest('/api/enroll', { method: 'DELETE' })
    await refresh()
    navigate('/enroll')
  }, [refresh, navigate])
}
