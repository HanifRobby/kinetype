import { Navigate, Outlet } from 'react-router'
import { useSession } from '../shared/session/useSession'
import { Spinner } from '../shared/ui/Spinner'

export function RedirectSignedIn() {
  const { loading, signedInPath } = useSession()

  if (loading) {
    return <Spinner label="Loading" />
  }

  if (signedInPath) {
    return <Navigate to={signedInPath} replace />
  }

  return <Outlet />
}
