import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, type InitialEntry } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import type { SessionView } from '../../shared/api/types'
import { SessionProvider } from '../../shared/session/SessionProvider'
import { jsonResponse } from '../../test/stubApi'
import { RegisterPage } from './RegisterPage'
import { SignInPage } from './SignInPage'

const anonymousSession: SessionView = {
  stage: 'anonymous',
  username: null,
  enrolled: false,
  registration_requires_invite: false,
  public: false,
}

function sessionRequests(fetchMock: ReturnType<typeof renderAuth>) {
  return fetchMock.mock.calls.filter(([path]) => path === '/api/session').length
}

function renderAuth(
  entry: InitialEntry,
  postResponse: Response,
  sessionAfter = anonymousSession,
  registrationRequiresInvite = false,
  isPublic = false,
) {
  let sessionRequests = 0
  const fetchMock = vi.fn(async (path: string) => {
    if (path === '/api/session') {
      sessionRequests += 1
      const sessionBefore = {
        ...anonymousSession,
        registration_requires_invite: registrationRequiresInvite,
        public: isPublic,
      }
      return jsonResponse(sessionRequests === 1 ? sessionBefore : sessionAfter)
    }

    return postResponse
  })
  vi.stubGlobal('fetch', fetchMock)

  render(
    <MemoryRouter initialEntries={[entry]}>
      <SessionProvider>
        <Routes>
          <Route path="/sign-in" element={<SignInPage />} />
          <Route path="/register" element={<RegisterPage />} />
        </Routes>
      </SessionProvider>
    </MemoryRouter>,
  )

  return fetchMock
}

async function fillAndSubmit(
  submitName: string,
  username: string,
  password: string,
  inviteCode?: string,
) {
  const user = userEvent.setup()
  await user.type(screen.getByLabelText('Username'), username)
  await user.type(screen.getByLabelText('Password'), password)
  if (inviteCode !== undefined) {
    await user.type(screen.getByLabelText('Invite code'), inviteCode)
  }
  await user.click(screen.getByRole('button', { name: submitName }))
}

describe('SignInPage', () => {
  it('sign in posts the credentials and refreshes the session', async () => {
    const fetchMock = renderAuth('/sign-in', jsonResponse({ username: 'ana', next: 'challenge' }), {
      stage: 'password_ok',
      username: 'ana',
      enrolled: true,
      registration_requires_invite: false,
      public: false,
    })

    await fillAndSubmit('Continue', 'ana', 'correct horse')

    await vi.waitFor(() => expect(sessionRequests(fetchMock)).toBe(2))
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/login',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ username: 'ana', password: 'correct horse' }),
      }),
    )
  })

  it('shows wrong credentials under the password field on 401', async () => {
    renderAuth('/sign-in', jsonResponse({ detail: 'Wrong username or password' }, 401))

    await fillAndSubmit('Continue', 'ana', 'wrong one')

    expect(await screen.findByText('Wrong username or password')).toBeInTheDocument()
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription(
      'Wrong username or password',
    )
  })

  it('shows a generic message on other errors', async () => {
    renderAuth('/sign-in', jsonResponse({ detail: 'boom' }, 500))

    await fillAndSubmit('Continue', 'ana', 'correct horse')

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong')
  })

  it('shows a readable message when sign-in is rate limited', async () => {
    renderAuth('/sign-in', jsonResponse({ detail: 'Too many requests' }, 429))

    await fillAndSubmit('Continue', 'ana', 'correct horse')

    expect(await screen.findByRole('alert')).toHaveTextContent('Too many requests')
  })

  it('shows the message carried in location state', () => {
    renderAuth(
      { pathname: '/sign-in', state: { message: 'Too many attempts. Sign in again.' } },
      jsonResponse({}),
    )

    expect(screen.getByRole('alert')).toHaveTextContent('Too many attempts. Sign in again.')
  })

  it('clears the carried message on submit', async () => {
    renderAuth(
      { pathname: '/sign-in', state: { message: 'Too many attempts. Sign in again.' } },
      jsonResponse({ detail: 'Wrong username or password' }, 401),
    )

    await fillAndSubmit('Continue', 'ana', 'wrong one')

    expect(await screen.findByText('Wrong username or password')).toBeInTheDocument()
    expect(screen.queryByText('Too many attempts. Sign in again.')).not.toBeInTheDocument()
  })

  it('links to register', () => {
    renderAuth('/sign-in', jsonResponse({}))

    expect(screen.getByRole('link', { name: 'Build your typing profile' })).toHaveAttribute(
      'href',
      '/register',
    )
  })
})

describe('RegisterPage', () => {
  it('shows and submits the invite code when the server requires one', async () => {
    const fetchMock = renderAuth(
      '/register',
      jsonResponse({ username: 'new_user', next: 'enroll' }, 201),
      { ...anonymousSession, stage: 'password_ok', username: 'new_user' },
      true,
    )

    await fillAndSubmit('Create account', 'new_user', 'long enough pw', 'friends-only')

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/register',
      expect.objectContaining({
        body: JSON.stringify({
          username: 'new_user',
          password: 'long enough pw',
          invite_code: 'friends-only',
        }),
      }),
    )
  })

  it('says what is stored and needs consent on a public server', async () => {
    const fetchMock = renderAuth(
      '/register',
      jsonResponse({ username: 'new_user', next: 'enroll' }, 201),
      anonymousSession,
      true,
      true,
    )

    const consent = await screen.findByRole('checkbox', { name: /I agree/ })
    expect(consent).toBeRequired()
    expect(consent).not.toBeChecked()
    expect(screen.getByText(/hash of your password/)).toBeInTheDocument()
    expect(screen.getByText(/not used for research and not shared/)).toBeInTheDocument()
    expect(screen.getByText(/person who runs this server/)).toBeInTheDocument()
    expect(screen.getByText(/backups for up to 8 days/)).toBeInTheDocument()
    expect(screen.getByText(/logs the IP address/)).toBeInTheDocument()

    await userEvent.click(consent)
    await fillAndSubmit('Create account', 'new_user', 'long enough pw', 'friends-only')

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/register',
      expect.objectContaining({
        body: JSON.stringify({
          username: 'new_user',
          password: 'long enough pw',
          invite_code: 'friends-only',
          consent: true,
        }),
      }),
    )
  })

  it('shows a load error with a retry when the first session call fails', async () => {
    const responses = [
      jsonResponse({ detail: 'Server error' }, 502),
      jsonResponse({ ...anonymousSession, registration_requires_invite: true, public: true }),
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => responses.shift()),
    )
    render(
      <MemoryRouter initialEntries={['/register']}>
        <SessionProvider>
          <RegisterPage />
        </SessionProvider>
      </MemoryRouter>,
    )

    expect(await screen.findByRole('alert')).toHaveTextContent('The sign-up form could not load.')
    expect(screen.queryByRole('button', { name: 'Create account' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByRole('checkbox', { name: /I agree/ })).toBeInTheDocument()
    expect(screen.getByLabelText('Invite code')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('does not send a sign-up without consent on a public server', async () => {
    const fetchMock = renderAuth('/register', jsonResponse({}), anonymousSession, true, true)
    await screen.findByRole('checkbox', { name: /I agree/ })

    await fillAndSubmit('Create account', 'new_user', 'long enough pw', 'friends-only')

    expect(fetchMock).not.toHaveBeenCalledWith('/api/register', expect.anything())
  })

  it('shows the server message when consent is missing', async () => {
    renderAuth(
      '/register',
      jsonResponse({ detail: 'Agree to the stored data to create an account' }, 400),
    )

    await fillAndSubmit('Create account', 'new_user', 'long enough pw')

    expect(await screen.findByRole('alert')).toHaveTextContent('Agree to the stored data')
  })

  it('keeps the local sign-up without a consent question', async () => {
    const fetchMock = renderAuth('/register', jsonResponse({}, 201))

    await fillAndSubmit('Create account', 'new_user', 'long enough pw')

    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/register',
      expect.objectContaining({
        body: JSON.stringify({ username: 'new_user', password: 'long enough pw' }),
      }),
    )
  })

  it('shows the invite rejection message', async () => {
    renderAuth(
      '/register',
      jsonResponse({ detail: 'A valid invite code is required' }, 403),
      anonymousSession,
      true,
    )

    await fillAndSubmit('Create account', 'new_user', 'long enough pw', 'wrong-code')

    expect(await screen.findByText('A valid invite code is required')).toBeInTheDocument()
  })

  it('shows a readable message when registration is rate limited', async () => {
    renderAuth(
      '/register',
      jsonResponse({ detail: 'Too many requests' }, 429),
      anonymousSession,
      true,
    )

    await fillAndSubmit('Create account', 'new_user', 'long enough pw', 'friends-only')

    expect(await screen.findByRole('alert')).toHaveTextContent('Too many requests')
  })

  it('registers and refreshes the session', async () => {
    const fetchMock = renderAuth(
      '/register',
      jsonResponse({ username: 'new_user', next: 'enroll' }, 201),
      {
        stage: 'password_ok',
        username: 'new_user',
        enrolled: false,
        registration_requires_invite: false,
        public: false,
      },
    )

    await fillAndSubmit('Create account', 'new_user', 'long enough pw')

    await vi.waitFor(() => expect(sessionRequests(fetchMock)).toBe(2))
    expect(screen.queryByLabelText('Invite code')).not.toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/register',
      expect.objectContaining({ method: 'POST' }),
    )
  })

  it('shows username is taken under the username field on 409', async () => {
    renderAuth('/register', jsonResponse({ detail: 'Username is taken' }, 409))

    await fillAndSubmit('Create account', 'new_user', 'long enough pw')

    expect(await screen.findByText('Username is taken')).toBeInTheDocument()
    expect(screen.getByLabelText('Username')).toHaveAccessibleDescription('Username is taken')
  })

  it('shows a generic message on a 422', async () => {
    renderAuth('/register', jsonResponse({ detail: [{ msg: 'too short' }] }, 422))

    await fillAndSubmit('Create account', 'new_user', 'long enough pw')

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong. Try again.')
  })

  it('links back to sign in', () => {
    renderAuth('/register', jsonResponse({}))

    expect(within(screen.getByRole('main')).getByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'href',
      '/sign-in',
    )
  })
})
