import { Navigate, Outlet, useLocation } from 'react-router'
import { useSession } from '../shared/session/useSession'
import { Spinner } from '../shared/ui/Spinner'

const openWithoutConsent = ['/consent', '/delete-account']

type RequireStageProps = {
  stage: 'password_ok' | 'verified'
}

export function RequireStage({ stage }: RequireStageProps) {
  const { session, loading, pending, signedInPath } = useSession()
  const { pathname } = useLocation()

  if (loading) {
    return <Spinner label="Loading" />
  }

  if (!signedInPath) {
    return <Navigate to="/sign-in" replace />
  }

  if (session.consent_required && !openWithoutConsent.includes(pathname)) {
    return <Navigate to="/consent" replace />
  }

  if (stage === 'verified' && pending) {
    return <Navigate to={signedInPath} replace />
  }

  return <Outlet />
}
