import { Link, Navigate } from 'react-router'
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
  const { rebuildNow, pending, failed } = useRebuildProfile()

  if (!session.public) {
    return <Navigate to="/profile" replace />
  }

  return (
    <PageShell headerMode="app">
      <PageHeading
        title="Rebuild your typing profile"
        intro="This deletes your typing samples and your check history with its scores and tags, and signs you out on other devices. It cannot be undone. Then you type five new sentences."
      />

      <Card>
        <h2 className={styles.title}>Keep a copy first</h2>
        <DownloadButton path="/api/export.json">Download my data (JSON)</DownloadButton>
      </Card>

      <Card>
        <h2 className={styles.title}>Confirm the rebuild</h2>
        <p className={styles.note}>{backupNote}</p>
        <p className={styles.note}>
          If somebody else may know your password,{' '}
          <Link to="/change-password">change it first</Link>.
        </p>
        {failed && <Alert>{genericErrorMessage}</Alert>}

        <div className={styles.actions}>
          <Button variant="danger" busy={pending} onClick={() => void rebuildNow()}>
            Delete and rebuild
          </Button>
          <ButtonLink to="/profile" variant="secondary">
            Keep my profile
          </ButtonLink>
        </div>
      </Card>
    </PageShell>
  )
}
