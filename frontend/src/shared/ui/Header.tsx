import { Link, useNavigate } from 'react-router'
import { useSession } from '../session/useSession'
import { AccountMenu } from './AccountMenu'
import styles from './Header.module.css'
import { Logo } from './Logo'

type HeaderProps = {
  mode: 'public' | 'pending' | 'app'
}

export function Header({ mode }: HeaderProps) {
  const { session, signOut } = useSession()
  const navigate = useNavigate()

  async function cancelSignIn() {
    await signOut().catch(() => undefined)
    navigate('/')
  }

  return (
    <header className={styles.header}>
      <Logo />

      {mode === 'public' && (
        <nav className={styles.nav}>
          <Link to="/sign-in" className={styles.signIn}>
            Sign in
          </Link>
          <Link to="/register" className={styles.getStarted}>
            Get started
          </Link>
        </nav>
      )}

      {mode === 'pending' && (
        <div className={styles.pending}>
          {session.username && <span>Signing in as {session.username}</span>}
          <button type="button" className={styles.cancel} onClick={() => void cancelSignIn()}>
            Cancel
          </button>
        </div>
      )}

      {mode === 'app' && <AccountMenu />}
    </header>
  )
}
