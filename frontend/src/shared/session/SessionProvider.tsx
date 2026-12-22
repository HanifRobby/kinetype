import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { apiRequest, setUnauthorizedHandler } from '../api/client'
import type { SessionView } from '../api/types'
import { anonymousSession, SessionContext } from './useSession'

function loadSession(): Promise<SessionView> {
  return apiRequest<SessionView>('/api/session').catch(() => anonymousSession)
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const [session, setSession] = useState<SessionView>(anonymousSession)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    setSession(await loadSession())
  }, [])

  const forget = useCallback(() => setSession(anonymousSession), [])

  const signOut = useCallback(async () => {
    await apiRequest('/api/logout', { method: 'POST' }).catch(() => undefined)
    setSession(anonymousSession)
  }, [])

  useEffect(() => {
    void loadSession()
      .then(setSession)
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setSession(anonymousSession)
      navigate('/sign-in', { replace: true })
    })
    return () => setUnauthorizedHandler(null)
  }, [navigate])

  const value = useMemo(
    () => ({ session, loading, refresh, signOut, forget }),
    [session, loading, refresh, signOut, forget],
  )

  return <SessionContext value={value}>{children}</SessionContext>
}
