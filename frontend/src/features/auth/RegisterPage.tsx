import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { ApiError } from '../../shared/api/client'
import { useSession } from '../../shared/session/useSession'
import { Button } from '../../shared/ui/Button'
import { LoadError } from '../../shared/ui/LoadError'
import { genericErrorMessage } from '../../shared/ui/messages'
import { TextField } from '../../shared/ui/TextField'
import { register } from './authApi'
import { AuthPanel } from './AuthPanel'
import { DataConsent } from './DataConsent'

const usernameTaken = 'Username is taken'

export function RegisterPage() {
  const { refresh, session, loadFailed } = useSession()

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [inviteCode, setInviteCode] = useState('')
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [usernameError, setUsernameError] = useState<string>()
  const [formError, setFormError] = useState<string>()

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setUsernameError(undefined)
    setFormError(undefined)

    try {
      await register({
        username,
        password,
        invite_code: session.registration_requires_invite ? inviteCode : undefined,
        consent: session.public ? consent : undefined,
      })
      await refresh()
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setUsernameError(usernameTaken)
      } else if (error instanceof ApiError && [400, 403, 429].includes(error.status)) {
        setFormError(error.detail)
      } else {
        setFormError(genericErrorMessage)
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
      {loadFailed ? (
        <LoadError message="The sign-up form could not load." onRetry={() => void refresh()} />
      ) : (
        <>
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
          {session.registration_requires_invite && (
            <TextField
              label="Invite code"
              autoComplete="off"
              required
              maxLength={128}
              value={inviteCode}
              onChange={(event) => setInviteCode(event.target.value)}
            />
          )}
          {session.public && <DataConsent checked={consent} onChange={setConsent} />}
          <Button type="submit" busy={busy}>
            Create account
          </Button>
        </>
      )}
    </AuthPanel>
  )
}
