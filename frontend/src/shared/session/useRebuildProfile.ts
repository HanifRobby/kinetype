import { useCallback, useState } from 'react'
import { useNavigate } from 'react-router'
import { ApiError, apiRequest } from '../api/client'
import { useSession } from './useSession'

export function useRebuildProfile() {
  const { refresh } = useSession()
  const navigate = useNavigate()
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)

  const rebuild = useCallback(async () => {
    setPending(true)
    setFailed(false)

    try {
      await apiRequest('/api/enroll', { method: 'DELETE' })
      await refresh()
      navigate('/enroll')
    } catch (error) {
      setFailed(!(error instanceof ApiError && error.status === 401))
    } finally {
      setPending(false)
    }
  }, [refresh, navigate])

  return { rebuild, pending, failed }
}
