import type { FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { Alert } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { ButtonLink } from '../../shared/ui/ButtonLink'
import { Card } from '../../shared/ui/Card'
import { PageHeading } from '../../shared/ui/PageHeading'
import { PageShell } from '../../shared/ui/PageShell'
import { PasswordField } from '../../shared/ui/PasswordField'
import { passwordRule, repeatPasswordRule, useFormFields } from '../../shared/ui/useFormFields'
import { changePassword } from './accountApi'
import styles from './DeleteAccountPage.module.css'
import { usePasswordAction } from './usePasswordAction'

type ChangePasswordField = 'currentPassword' | 'newPassword' | 'repeatPassword'

export function ChangePasswordPage() {
  const navigate = useNavigate()

  const form = useFormFields<ChangePasswordField>({
    currentPassword: (value) => (!value ? 'Enter your current password.' : undefined),
    newPassword: passwordRule,
    repeatPassword: (value, values) => repeatPasswordRule(value, values.newPassword),
  })

  const { busy, formError, run } = usePasswordAction((message) => {
    form.setFieldError('currentPassword', message)
  })

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!form.validate(['currentPassword', 'newPassword', 'repeatPassword'])) {
      return
    }

    form.markSent()
    void run(
      () => changePassword(form.values.currentPassword, form.values.newPassword),
      () => {
        navigate('/settings', {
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
        intro="This signs you out on your other devices. You cannot recover a forgotten password on this site, so keep the new one in a safe place."
      />

      <Card>
        <h2 className={styles.title}>Confirm with your current password</h2>
        {formError && <Alert>{formError}</Alert>}

        <form className={styles.form} onSubmit={handleSubmit} noValidate>
          <PasswordField
            label="Current password"
            autoComplete="current-password"
            hideSignal={form.hideSignal}
            {...form.fieldProps('currentPassword')}
          />
          <PasswordField
            label="New password"
            autoComplete="new-password"
            hideSignal={form.hideSignal}
            {...form.fieldProps('newPassword')}
          />
          <PasswordField
            label="Repeat new password"
            autoComplete="new-password"
            hideSignal={form.hideSignal}
            {...form.fieldProps('repeatPassword')}
          />
          <div className={styles.actions}>
            <Button type="submit" busy={busy}>
              Change password
            </Button>
            <ButtonLink to="/settings" variant="secondary">
              Keep my password
            </ButtonLink>
          </div>
        </form>
      </Card>
    </PageShell>
  )
}
