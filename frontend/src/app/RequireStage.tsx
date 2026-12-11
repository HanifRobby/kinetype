import { Navigate, Outlet } from 'react-router'
import { useSession } from '../shared/session/useSession'
import { Spinner } from '../shared/ui/Spinner'

type RequireStageProps = {
  stage: 'password_ok' | 'verified'
}

export function RequireStage({ stage }: RequireStageProps) {
  const { session, loading } = useSession()

  if (loading) {
    return <Spinner label="Loading" />
  }

  if (session.stage === 'anonymous') {
    return <Navigate to="/sign-in" replace />
  }

  if (stage === 'verified' && session.stage === 'password_ok') {
    return <Navigate to={session.enrolled ? '/challenge' : '/enroll'} replace />
  }

  return <Outlet />
}
