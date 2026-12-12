import { Link } from 'react-router'
import styles from './Logo.module.css'

type LogoProps = {
  to?: string
}

export function Logo({ to }: LogoProps) {
  const content = (
    <>
      <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
        <rect width="28" height="28" rx="7" className={styles.mark} />
        <rect x="6" y="7" width="9" height="3" rx="1.5" className={styles.bar} />
        <rect x="17" y="7" width="5" height="3" rx="1.5" className={styles.bar} />
        <rect x="6" y="12.5" width="4" height="3" rx="1.5" className={styles.bar} />
        <rect x="12" y="12.5" width="10" height="3" rx="1.5" className={styles.bar} />
        <rect x="6" y="18" width="12" height="3" rx="1.5" className={styles.bar} />
      </svg>
      <span className={styles.name}>KineType</span>
    </>
  )

  if (!to) {
    return <div className={styles.logo}>{content}</div>
  }

  return (
    <Link to={to} aria-label="KineType home" className={styles.logo}>
      {content}
    </Link>
  )
}
