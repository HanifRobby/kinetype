import { Link } from 'react-router'
import { useRebuildProfile } from '../../shared/session/useRebuildProfile'
import { useSession } from '../../shared/session/useSession'
import { Alert } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { ButtonLink } from '../../shared/ui/ButtonLink'
import { Card } from '../../shared/ui/Card'
import { DownloadButton } from '../../shared/ui/DownloadButton'
import { backupNote, genericErrorMessage } from '../../shared/ui/messages'
import { PageHeading } from '../../shared/ui/PageHeading'
import { PageShell } from '../../shared/ui/PageShell'
import styles from './DeleteAccountPage.module.css'

export function RebuildProfilePage() {
  const { session } = useSession()
  const { rebuild, pending, failed } = useRebuildProfile()

  const intro = session.public
    ? 'This deletes your typing samples and your check history with its scores and tags, and signs you out on other devices. It cannot be undone. Then you type five new sentences.'
    : 'This deletes your typing samples and learned checks. Your other checks stay. Then you type five new sentences.'

  return (
    <PageShell headerMode="app">
      <PageHeading title="Rebuild your typing profile" intro={intro} />

      <Card>
        <h2 className={styles.title}>Keep a copy first</h2>
        <DownloadButton path="/api/export.json">Download my data (JSON)</DownloadButton>
      </Card>

      <Card>
        <h2 className={styles.title}>Confirm the rebuild</h2>
        {session.public && <p className={styles.note}>{backupNote}</p>}
        <p className={styles.note}>
          If somebody else may know your password,{' '}
          <Link to="/change-password">change it first</Link>.
        </p>
        {failed && <Alert>{genericErrorMessage}</Alert>}

        <div className={styles.actions}>
          <Button variant="danger" busy={pending} onClick={() => void rebuild()}>
            Delete and rebuild
          </Button>
          <ButtonLink to="/settings" variant="secondary">
            Keep my profile
          </ButtonLink>
        </div>
      </Card>
    </PageShell>
  )
}
