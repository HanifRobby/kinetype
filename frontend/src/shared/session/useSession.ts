import { createContext, useContext } from 'react'
import type { SessionView } from '../api/types'

export type SessionContextValue = {
  session: SessionView
  loading: boolean
  refresh: () => Promise<void>
  signOut: () => Promise<void>
}

export const anonymousSession: SessionView = { stage: 'anonymous', username: null, enrolled: false }

export const SessionContext = createContext<SessionContextValue | null>(null)

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext)
  if (!value) {
    throw new Error('useSession must be used inside SessionProvider')
  }
  return value
}
