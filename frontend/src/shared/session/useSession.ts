import { createContext, useContext } from 'react'
import type { SessionView } from '../api/types'

export type SessionContextValue = {
  session: SessionView
  loading: boolean
  loadFailed: boolean
  refresh: () => Promise<void>
  signOut: () => Promise<void>
  forget: () => void
}

export const anonymousSession: SessionView = {
  stage: 'anonymous',
  username: null,
  enrolled: false,
  registration_requires_invite: false,
  public: false,
}

export function signedOutSession(session: SessionView): SessionView {
  return { ...session, stage: 'anonymous', username: null, enrolled: false }
}

export const SessionContext = createContext<SessionContextValue | null>(null)

export function useSession() {
  const value = useContext(SessionContext)
  if (!value) {
    throw new Error('useSession must be used inside SessionProvider')
  }

  const { stage, enrolled } = value.session
  const verified = stage === 'verified'
  const pending = stage === 'password_ok'
  const pendingPath = enrolled ? '/challenge' : '/enroll'
  const signedInPath = verified ? '/profile' : pending ? pendingPath : undefined

  return { ...value, verified, pending, signedInPath }
}
