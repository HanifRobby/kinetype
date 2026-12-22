import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { apiRequest, setUnauthorizedHandler } from '../api/client'
import type { SessionView } from '../api/types'
import { anonymousSession, SessionContext, signedOutSession } from './useSession'

function loadSession(): Promise<SessionView | null> {
  return apiRequest<SessionView>('/api/session').catch(() => null)
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const [session, setSession] = useState<SessionView>(anonymousSession)
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)

  const show = useCallback((loaded: SessionView | null) => {
    setSession(loaded ?? signedOutSession)
    setLoadFailed(loaded === null)
  }, [])

  const refresh = useCallback(async () => show(await loadSession()), [show])

  const forget = useCallback(() => setSession(signedOutSession), [])

  const signOut = useCallback(async () => {
    await apiRequest('/api/logout', { method: 'POST' }).catch(() => undefined)
    setSession(signedOutSession)
  }, [])

  useEffect(() => {
    void loadSession()
      .then(show)
      .finally(() => setLoading(false))
  }, [show])

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setSession(signedOutSession)
      navigate('/sign-in', { replace: true })
    })
    return () => setUnauthorizedHandler(null)
  }, [navigate])

  const value = useMemo(
    () => ({ session, loading, loadFailed, refresh, signOut, forget }),
    [session, loading, loadFailed, refresh, signOut, forget],
  )

  return <SessionContext value={value}>{children}</SessionContext>
}
