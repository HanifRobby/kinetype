import { Link } from 'react-router'
import { PageHeading } from '../shared/ui/PageHeading'
import { PageShell } from '../shared/ui/PageShell'
import styles from './NotFoundPage.module.css'

export function NotFoundPage() {
  return (
    <PageShell headerMode="public">
      <PageHeading title="Page not found" intro="There is no page at this address." />
      <Link to="/" className={styles.link}>
        Go to the start page
      </Link>
    </PageShell>
  )
}
