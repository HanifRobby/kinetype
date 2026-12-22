import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { ApiError } from '../../shared/api/client'
import { useSession } from '../../shared/session/useSession'
import { Button } from '../../shared/ui/Button'
import { genericErrorMessage } from '../../shared/ui/messages'
import { TextField } from '../../shared/ui/TextField'
import { login } from './authApi'
import { AuthPanel } from './AuthPanel'

const wrongCredentials = 'Wrong username or password'

export function SignInPage() {
  const { refresh } = useSession()
  const navigate = useNavigate()
  const location = useLocation()
  const { message, notice } = (location.state as { message?: string; notice?: string } | null) ?? {}

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [passwordError, setPasswordError] = useState<string>()
  const [formError, setFormError] = useState<string>()

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setPasswordError(undefined)
    setFormError(undefined)
    navigate('.', { replace: true, state: null })

    try {
      await login({ username, password })
      await refresh()
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setPasswordError(wrongCredentials)
      } else if (error instanceof ApiError && error.status === 429) {
        setFormError(error.detail)
      } else {
        setFormError(genericErrorMessage)
      }

      setBusy(false)
    }
  }

  return (
    <AuthPanel
      title="Sign in"
      intro="After your password, you'll type one short sentence to confirm it's you."
      alert={formError ?? message}
      notice={notice}
      onSubmit={(event) => void handleSubmit(event)}
      footer={
        <>
          New to KineType? <Link to="/register">Build your typing profile</Link>
        </>
      }
    >
      <TextField
        label="Username"
        autoComplete="username"
        required
        value={username}
        onChange={(event) => setUsername(event.target.value)}
      />
      <TextField
        label="Password"
        type="password"
        autoComplete="current-password"
        required
        value={password}
        error={passwordError}
        onChange={(event) => setPassword(event.target.value)}
      />
      <Button type="submit" busy={busy}>
        Continue
      </Button>
    </AuthPanel>
  )
}
