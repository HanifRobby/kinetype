import { startTransition, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { ApiError } from '../../shared/api/client'
import { useSession } from '../../shared/session/useSession'
import { Alert } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { ButtonLink } from '../../shared/ui/ButtonLink'
import { Card } from '../../shared/ui/Card'
import { DownloadButton } from '../../shared/ui/DownloadButton'
import { backupNote, genericErrorMessage, serverLogNote } from '../../shared/ui/messages'
import { PageHeading } from '../../shared/ui/PageHeading'
import { PageShell } from '../../shared/ui/PageShell'
import { TextField } from '../../shared/ui/TextField'
import { deleteAccount } from './accountApi'
import styles from './DeleteAccountPage.module.css'

export function DeleteAccountPage() {
  const { session, verified, pending, signedInPath = '/', forget } = useSession()
  const navigate = useNavigate()

  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [passwordError, setPasswordError] = useState<string>()
  const [formError, setFormError] = useState<string>()

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setPasswordError(undefined)
    setFormError(undefined)

    try {
      await deleteAccount(password)
      startTransition(() => {
        forget()
        navigate('/sign-in', { replace: true, state: { notice: 'Your account is deleted.' } })
      })
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) {
        setPasswordError(error.detail)
      } else if (error instanceof ApiError && error.status === 429) {
        setFormError(error.detail)
      } else {
        setFormError(genericErrorMessage)
      }

      setBusy(false)
    }
  }

  return (
    <PageShell headerMode={pending && session.enrolled ? 'pending' : 'app'}>
      <PageHeading
        title="Delete your account"
        intro="This deletes your username, password hash, typing samples, scores, tags and settings, and signs you out everywhere. It cannot be undone."
      />

      <Card>
        <h2 className={styles.title}>Keep a copy first</h2>
        {verified ? (
          <DownloadButton path="/api/export.json">Download my data (JSON)</DownloadButton>
        ) : (
          <p className={styles.note}>
            To download your data, pass the typing check first. You can delete the account without
            it.
          </p>
        )}
      </Card>

      <Card>
        <h2 className={styles.title}>Confirm with your password</h2>
        {session.public && (
          <p className={styles.note}>
            {backupNote} {serverLogNote}
          </p>
        )}
        {formError && <Alert>{formError}</Alert>}

        <form className={styles.form} onSubmit={(event) => void handleSubmit(event)}>
          <TextField
            label="Password"
            type="password"
            autoComplete="current-password"
            required
            minLength={8}
            maxLength={128}
            value={password}
            error={passwordError}
            onChange={(event) => setPassword(event.target.value)}
          />
          <div className={styles.actions}>
            <Button type="submit" variant="danger" busy={busy}>
              Delete my account
            </Button>
            <ButtonLink to={signedInPath} variant="secondary">
              Keep my account
            </ButtonLink>
          </div>
        </form>
      </Card>
    </PageShell>
  )
}
