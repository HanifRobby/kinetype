import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { Alert } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { ButtonLink } from '../../shared/ui/ButtonLink'
import { Card } from '../../shared/ui/Card'
import { PageHeading } from '../../shared/ui/PageHeading'
import { PageShell } from '../../shared/ui/PageShell'
import { TextField } from '../../shared/ui/TextField'
import { changePassword } from './accountApi'
import styles from './DeleteAccountPage.module.css'
import { usePasswordAction } from './usePasswordAction'

export function ChangePasswordPage() {
  const navigate = useNavigate()

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [repeatPassword, setRepeatPassword] = useState('')
  const [repeatError, setRepeatError] = useState<string>()
  const { busy, passwordError, formError, clearErrors, run } = usePasswordAction()

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setRepeatError(undefined)

    if (newPassword !== repeatPassword) {
      clearErrors()
      setRepeatError('The passwords do not match.')
      return
    }

    await run(
      () => changePassword(currentPassword, newPassword),
      () => {
        navigate('/profile', {
          replace: true,
          state: { notice: 'Your password is changed. Your other devices are signed out.' },
        })
      },
    )
  }

  return (
    <PageShell headerMode="app">
      <PageHeading
        title="Change your password"
        intro="This signs you out on your other devices. There is no password recovery, so keep the new password in a safe place."
      />

      <Card>
        <h2 className={styles.title}>Confirm with your current password</h2>
        {formError && <Alert>{formError}</Alert>}

        <form className={styles.form} onSubmit={(event) => void handleSubmit(event)}>
          <TextField
            label="Current password"
            type="password"
            autoComplete="current-password"
            required
            minLength={8}
            maxLength={128}
            value={currentPassword}
            error={passwordError}
            onChange={(event) => setCurrentPassword(event.target.value)}
          />
          <TextField
            label="New password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={128}
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
          />
          <TextField
            label="Repeat new password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={128}
            value={repeatPassword}
            error={repeatError}
            onChange={(event) => setRepeatPassword(event.target.value)}
          />
          <div className={styles.actions}>
            <Button type="submit" busy={busy}>
              Change password
            </Button>
            <ButtonLink to="/profile" variant="secondary">
              Keep my password
            </ButtonLink>
          </div>
        </form>
      </Card>
    </PageShell>
  )
}
