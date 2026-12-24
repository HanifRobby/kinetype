import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { ApiError } from '../../shared/api/client'
import { useSession } from '../../shared/session/useSession'
import { Alert } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { ButtonLink } from '../../shared/ui/ButtonLink'
import { Card } from '../../shared/ui/Card'
import { genericErrorMessage } from '../../shared/ui/messages'
import { PageHeading } from '../../shared/ui/PageHeading'
import { PageShell } from '../../shared/ui/PageShell'
import { agreeToStoredData } from './authApi'
import styles from './ConsentPage.module.css'
import { PRIVACY_VERSION } from './privacyVersion'

export function ConsentPage() {
  const { session, signedInPath = '/', refresh, signOut } = useSession()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string>()

  if (!session.consent_required) {
    return <Navigate to={signedInPath} replace />
  }

  async function agree() {
    setBusy(true)
    setFormError(undefined)

    try {
      await agreeToStoredData(PRIVACY_VERSION)
      await refresh()
    } catch (error) {
      const refused = error instanceof ApiError && error.status === 400
      setFormError(refused ? error.detail : genericErrorMessage)
      setBusy(false)
    }
  }

  async function signOutAndLeave() {
    await signOut()
    navigate('/')
  }

  return (
    <PageShell headerMode="pending">
      <PageHeading
        title="Agree to the stored data"
        intro="KineType stores your account and typing data. Read how it is used, then agree to continue."
      />

      <Card>
        <Link to="/privacy" target="_blank" rel="noopener noreferrer" className={styles.dataLink}>
          How your data is used <span className={styles.srOnly}>(opens in a new tab)</span>
        </Link>

        {formError && <Alert>{formError}</Alert>}

        <div className={styles.actions}>
          <Button busy={busy} onClick={() => void agree()}>
            Agree and continue
          </Button>
          <Button variant="secondary" onClick={() => void signOutAndLeave()}>
            Sign out
          </Button>
          <ButtonLink to="/delete-account" variant="dangerOutline">
            Delete account
          </ButtonLink>
        </div>
      </Card>
    </PageShell>
  )
}
