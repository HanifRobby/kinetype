import { startTransition, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useSession } from '../../shared/session/useSession'
import { Alert } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { ButtonLink } from '../../shared/ui/ButtonLink'
import { Card } from '../../shared/ui/Card'
import { DownloadButton } from '../../shared/ui/DownloadButton'
import { backupNote, serverLogNote } from '../../shared/ui/messages'
import { PageHeading } from '../../shared/ui/PageHeading'
import { PageShell } from '../../shared/ui/PageShell'
import { PasswordField } from '../../shared/ui/PasswordField'
import { useFormFields } from '../../shared/ui/useFormFields'
import { deleteAccount } from './accountApi'
import styles from './DeleteAccountPage.module.css'
import { usePasswordAction } from './usePasswordAction'

export function DeleteAccountPage() {
  const { session, verified, pending, signedInPath = '/', forget } = useSession()
  const location = useLocation()
  const navigate = useNavigate()
  const from = (location.state as { from?: string } | null)?.from
  const backPath = verified || from === '/settings' ? '/settings' : signedInPath

  const form = useFormFields<'password'>({
    password: (value) => (!value ? 'Enter your password.' : undefined),
  })

  const { busy, formError, run } = usePasswordAction((message) => {
    form.setFieldError('password', message)
  })

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!form.validate(['password'])) {
      return
    }

    form.markSent()
    void run(
      () => deleteAccount(form.values.password),
      () => {
        startTransition(() => {
          forget()
          navigate('/sign-in', { replace: true, state: { notice: 'Your account is deleted.' } })
        })
      },
    )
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
            {session.consent_required
              ? 'To download your data, agree to the stored data and then pass the typing check. You can delete the account without doing either.'
              : 'To download your data, pass the typing check first. You can delete the account without it.'}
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

        <form className={styles.form} onSubmit={handleSubmit} noValidate>
          <PasswordField
            label="Password"
            autoComplete="current-password"
            hideSignal={form.hideSignal}
            {...form.fieldProps('password')}
          />
          <div className={styles.actions}>
            <Button type="submit" variant="danger" busy={busy}>
              Delete my account
            </Button>
            <ButtonLink to={backPath} variant="secondary">
              Keep my account
            </ButtonLink>
          </div>
        </form>
      </Card>
    </PageShell>
  )
}
