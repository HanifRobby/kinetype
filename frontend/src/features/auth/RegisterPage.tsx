import { useId, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { ApiError } from '../../shared/api/client'
import { useSession } from '../../shared/session/useSession'
import { Alert } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { LoadError } from '../../shared/ui/LoadError'
import { genericErrorMessage } from '../../shared/ui/messages'
import { PasswordField } from '../../shared/ui/PasswordField'
import { TextField } from '../../shared/ui/TextField'
import { passwordRule, repeatPasswordRule, useFormFields } from '../../shared/ui/useFormFields'
import { register } from './authApi'
import { AuthPanel } from './AuthPanel'
import styles from './RegisterPage.module.css'

const usernamePattern = /^[a-z0-9_]{3,32}$/
const usernameTaken = 'This username is taken. Choose another one.'
const invalidInvite = 'This code is not valid. Check it again.'

type RegisterField = 'username' | 'password' | 'repeatPassword' | 'inviteCode'

export function RegisterPage() {
  const { refresh, session, loadFailed } = useSession()
  const agreeId = useId()
  const agreeMessageId = `${agreeId}-message`
  const consentRef = useRef<HTMLInputElement>(null)

  const [consent, setConsent] = useState(false)
  const [consentError, setConsentError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string>()

  const form = useFormFields<RegisterField>({
    username: (value) =>
      usernamePattern.test(value) ? undefined : 'Use 3 to 32 characters: a–z, 0–9 or _',
    password: (value) => passwordRule(value),
    repeatPassword: (value, values) => repeatPasswordRule(value, values.password),
    inviteCode: (value) =>
      session.registration_requires_invite && !value ? 'Enter the code you received.' : undefined,
  })

  async function submitRegistration() {
    form.markSent()
    setBusy(true)
    setFormError(undefined)

    try {
      await register({
        username: form.values.username,
        password: form.values.password,
        invite_code: session.registration_requires_invite ? form.values.inviteCode : undefined,
        consent: session.public ? consent : undefined,
      })
      await refresh()
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        form.setFieldError('username', usernameTaken)
      } else if (
        error instanceof ApiError &&
        error.status === 403 &&
        session.registration_requires_invite
      ) {
        form.setFieldError('inviteCode', invalidInvite)
      } else if (error instanceof ApiError && [400, 403, 429].includes(error.status)) {
        setFormError(error.detail)
      } else {
        setFormError(genericErrorMessage)
      }

      setBusy(false)
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const activeKeys: RegisterField[] = session.registration_requires_invite
      ? ['username', 'password', 'repeatPassword', 'inviteCode']
      : ['username', 'password', 'repeatPassword']

    const fieldsValid = form.validate(activeKeys)
    const consentMissing = session.public && !consent
    setConsentError(consentMissing)

    if (!fieldsValid) {
      return
    }

    if (consentMissing) {
      consentRef.current?.focus()
      return
    }

    void submitRegistration()
  }

  return (
    <AuthPanel
      title="Create your account"
      intro="Next, you type five short sentences. It takes about 3 minutes."
      onSubmit={handleSubmit}
      footer={
        <>
          Already have an account? <Link to="/sign-in">Sign in</Link>
        </>
      }
    >
      {loadFailed ? (
        <LoadError message="The sign-up form could not load." onRetry={() => void refresh()} />
      ) : (
        <>
          <div className={styles.fields}>
            <TextField
              label="Username"
              autoComplete="username"
              spellCheck={false}
              autoCapitalize="none"
              {...form.fieldProps('username')}
            />
            <PasswordField
              label="Password"
              autoComplete="new-password"
              hideSignal={form.hideSignal}
              {...form.fieldProps('password')}
            />
            <PasswordField
              label="Repeat password"
              autoComplete="new-password"
              hideSignal={form.hideSignal}
              {...form.fieldProps('repeatPassword')}
            />
            {session.registration_requires_invite && (
              <TextField
                label="Invite code"
                autoComplete="off"
                spellCheck={false}
                autoCapitalize="none"
                {...form.fieldProps('inviteCode')}
              />
            )}
          </div>

          {session.public && (
            <div className={styles.agree}>
              <input
                ref={consentRef}
                id={agreeId}
                type="checkbox"
                checked={consent}
                aria-invalid={consentError ? true : undefined}
                aria-describedby={agreeMessageId}
                onChange={(event) => {
                  setConsent(event.target.checked)
                  setConsentError(false)
                }}
              />
              <label htmlFor={agreeId}>
                I agree that this server stores my account and typing data.
              </label>
              <Link
                to="/privacy"
                target="_blank"
                rel="noopener noreferrer"
                className={styles.dataLink}
              >
                How your data is used <span className={styles.srOnly}>(opens in a new tab)</span>
              </Link>
              <p
                id={agreeMessageId}
                role={consentError ? 'alert' : undefined}
                className={styles.agreeMessage}
              >
                {consentError && (
                  <>
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      aria-hidden="true"
                      className={styles.icon}
                    >
                      <circle cx="12" cy="12" r="9" />
                      <path d="M12 7.5v5M12 16v.5" />
                    </svg>
                    <span>Tick the box to create an account.</span>
                  </>
                )}
              </p>
            </div>
          )}

          {formError && <Alert>{formError}</Alert>}

          <Button type="submit" busy={busy}>
            Create account
          </Button>
        </>
      )}
    </AuthPanel>
  )
}
