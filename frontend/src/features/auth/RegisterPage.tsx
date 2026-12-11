import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { ApiError } from '../../shared/api/client'
import { useSession } from '../../shared/session/useSession'
import { Button } from '../../shared/ui/Button'
import { TextField } from '../../shared/ui/TextField'
import { register } from './authApi'
import { AuthPanel } from './AuthPanel'

const usernameTaken = 'Username is taken'
const genericError = 'Something went wrong. Try again.'

export function RegisterPage() {
  const { refresh } = useSession()
  const navigate = useNavigate()

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [usernameError, setUsernameError] = useState<string>()
  const [formError, setFormError] = useState<string>()

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setUsernameError(undefined)
    setFormError(undefined)

    try {
      await register({ username, password })
      await refresh()
      navigate('/enroll')
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setUsernameError(usernameTaken)
      } else if (error instanceof ApiError && error.status === 422) {
        setFormError(error.detail)
      } else {
        setFormError(genericError)
      }
      setBusy(false)
    }
  }

  return (
    <AuthPanel
      title="Create your account"
      intro="Username: 3 to 32 lowercase letters, numbers or underscores. Password: at least 8 characters."
      alert={formError}
      onSubmit={(event) => void handleSubmit(event)}
      footer={
        <>
          Already have an account? <Link to="/sign-in">Sign in</Link>
        </>
      }
    >
      <TextField
        label="Username"
        autoComplete="username"
        required
        pattern="[a-z0-9_]{3,32}"
        minLength={3}
        maxLength={32}
        value={username}
        error={usernameError}
        onChange={(event) => setUsername(event.target.value)}
      />
      <TextField
        label="Password"
        type="password"
        autoComplete="new-password"
        required
        minLength={8}
        maxLength={128}
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      <Button type="submit" busy={busy}>
        Create account
      </Button>
    </AuthPanel>
  )
}
