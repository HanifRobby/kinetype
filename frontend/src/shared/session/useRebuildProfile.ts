import { useCallback, useState } from 'react'
import { useNavigate } from 'react-router'
import { apiRequest } from '../api/client'
import { useSession } from './useSession'

export function useRebuildProfile() {
  const { refresh } = useSession()
  const navigate = useNavigate()
  const [pending, setPending] = useState(false)

  const rebuild = useCallback(async () => {
    setPending(true)
    try {
      await apiRequest('/api/enroll', { method: 'DELETE' })
      await refresh()
      navigate('/enroll')
    } finally {
      setPending(false)
    }
  }, [refresh, navigate])

  return { rebuild, pending }
}
