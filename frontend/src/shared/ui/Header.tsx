import { Link, useNavigate } from 'react-router'
import { useSession } from '../session/useSession'
import { AccountMenu } from './AccountMenu'
import styles from './Header.module.css'
import { Logo } from './Logo'

type HeaderProps = {
  mode: 'public' | 'pending' | 'app'
}

const logoTargets = {
  anonymous: '/',
  password_ok: undefined,
  verified: '/profile',
} as const

export function Header({ mode }: HeaderProps) {
  const { session, loading, signOut } = useSession()
  const visibleMode = mode === 'public' && session.stage === 'verified' ? 'app' : mode
  const navigate = useNavigate()

  async function cancelSignIn() {
    await signOut()
    navigate('/')
  }

  return (
    <header className={styles.header}>
      <Logo to={logoTargets[session.stage]} />

      {visibleMode === 'public' && !loading && (
        <nav className={styles.nav}>
          <Link to="/sign-in" className={styles.signIn}>
            Sign in
          </Link>
          <Link to="/register" className={styles.getStarted}>
            Get started
          </Link>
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
