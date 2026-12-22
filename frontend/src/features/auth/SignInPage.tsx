import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { ApiError } from '../../shared/api/client'
import { useSession } from '../../shared/session/useSession'
import { Alert } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { genericErrorMessage } from '../../shared/ui/messages'
import { PasswordField } from '../../shared/ui/PasswordField'
import { TextField } from '../../shared/ui/TextField'
import { useFormFields } from '../../shared/ui/useFormFields'
import { login } from './authApi'
import { AuthPanel } from './AuthPanel'
import styles from './RegisterPage.module.css'

const wrongCredentials = 'Wrong username or password'

type SignInField = 'username' | 'password'

export function SignInPage() {
  const { refresh } = useSession()
  const navigate = useNavigate()
  const location = useLocation()
  const { message, notice } = (location.state as { message?: string; notice?: string } | null) ?? {}

  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string>()

  const form = useFormFields<SignInField>({
    username: (value) => (!value.trim() ? 'Enter your username.' : undefined),
    password: (value) => (!value ? 'Enter your password.' : undefined),
  })

  async function submitSignIn() {
    form.markSent()
    setBusy(true)
    setFormError(undefined)
    navigate('.', { replace: true, state: null })

    try {
      await login({ username: form.values.username, password: form.values.password })
      await refresh()
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        form.setFieldError('password', wrongCredentials)
      } else if (error instanceof ApiError && error.status === 429) {
        setFormError(error.detail)
      } else {
        setFormError(genericErrorMessage)
      }

      setBusy(false)
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(undefined)

    if (!form.validate(['username', 'password'])) {
      return
    }

    void submitSignIn()
  }

  return (
    <AuthPanel
      title="Sign in"
      intro="After your password, you'll type one short sentence to confirm it's you."
      alert={message}
      notice={notice}
      onSubmit={handleSubmit}
      footer={
        <>
          New to KineType? <Link to="/register">Build your typing profile</Link>
        </>
      }
    >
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
          autoComplete="current-password"
          hideSignal={form.hideSignal}
          {...form.fieldProps('password')}
        />
      </div>

      {formError && <Alert>{formError}</Alert>}

      <Button type="submit" busy={busy}>
        Continue
      </Button>
    </AuthPanel>
  )
}
