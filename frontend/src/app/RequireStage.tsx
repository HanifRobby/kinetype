import { Navigate, Outlet } from 'react-router'
import { useSession } from '../shared/session/useSession'
import { Spinner } from '../shared/ui/Spinner'

type RequireStageProps = {
  stage: 'password_ok' | 'verified'
}

export function RequireStage({ stage }: RequireStageProps) {
  const { loading, pending, signedInPath } = useSession()

  if (loading) {
    return <Spinner label="Loading" />
  }

  if (!signedInPath) {
    return <Navigate to="/sign-in" replace />
  }

  if (stage === 'verified' && pending) {
    return <Navigate to={signedInPath} replace />
  }

  return <Outlet />
}
