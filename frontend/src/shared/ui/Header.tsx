import { Link, useLocation, useNavigate } from 'react-router'
import { useSession } from '../session/useSession'
import { AccountMenu } from './AccountMenu'
import styles from './Header.module.css'
import { Logo } from './Logo'
import { ThemeSelect } from './ThemeSelect'

type HeaderProps = {
  mode: 'public' | 'pending' | 'app'
}

function publicMode(verified: boolean, pending: boolean) {
  if (verified) {
    return 'app'
  }

  return pending ? 'pending' : 'public'
}

export function Header({ mode }: HeaderProps) {
  const { session, loading, verified, pending, signedInPath, signOut } = useSession()
  const visibleMode = mode === 'public' ? publicMode(verified, pending) : mode
  const logoTarget = loading ? undefined : (signedInPath ?? '/')
  const { pathname } = useLocation()
  const navigate = useNavigate()

  async function cancelSignIn() {
    await signOut()
    navigate('/')
  }

  return (
    <header className={styles.header}>
      <Logo to={logoTarget} />

      {visibleMode === 'public' && !loading && (
        <nav className={styles.nav}>
          <ThemeSelect />
          {pathname !== '/sign-in' && (
            <Link to="/sign-in" className={styles.signIn}>
              Sign in
            </Link>
          )}
          {pathname !== '/register' && (
            <Link to="/register" className={styles.getStarted}>
              Get started
            </Link>
          )}
        </nav>
      )}

      {visibleMode === 'pending' && (
        <div className={styles.pending}>
          {session.username && <span>Signing in as {session.username}</span>}
          <button type="button" className={styles.cancel} onClick={() => void cancelSignIn()}>
            Cancel
          </button>
        </div>
      )}

      {visibleMode === 'app' && <AccountMenu />}
    </header>
  )
}
