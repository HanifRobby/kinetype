import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation, type InitialEntry } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import type { SessionView } from '../../shared/api/types'
import { SessionProvider } from '../../shared/session/SessionProvider'
import { RegisterPage } from './RegisterPage'
import { SignInPage } from './SignInPage'

const anonymousSession: SessionView = { stage: 'anonymous', username: null, enrolled: false }

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status })
}

function PathProbe() {
  return <p>Now at {useLocation().pathname}</p>
}

function renderAuth(entry: InitialEntry, postResponse: Response, sessionAfter = anonymousSession) {
  let sessionRequests = 0
  const fetchMock = vi.fn(async (path: string) => {
    if (path === '/api/session') {
      sessionRequests += 1
      return jsonResponse(sessionRequests === 1 ? anonymousSession : sessionAfter)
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
          <Route path="/enroll" element={<PathProbe />} />
          <Route path="/challenge" element={<PathProbe />} />
        </Routes>
      </SessionProvider>
    </MemoryRouter>,
  )

  return fetchMock
}

async function fillAndSubmit(submitName: string, username: string, password: string) {
  const user = userEvent.setup()
  await user.type(screen.getByLabelText('Username'), username)
  await user.type(screen.getByLabelText('Password'), password)
  await user.click(screen.getByRole('button', { name: submitName }))
}

describe('SignInPage', () => {
  it('sign in with next challenge navigates to challenge', async () => {
    const fetchMock = renderAuth('/sign-in', jsonResponse({ username: 'ana', next: 'challenge' }), {
      stage: 'password_ok',
      username: 'ana',
      enrolled: true,
    })

    await fillAndSubmit('Continue', 'ana', 'correct horse')

    expect(await screen.findByText('Now at /challenge')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/login',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ username: 'ana', password: 'correct horse' }),
      }),
    )
  })

  it('sign in with next enroll navigates to enroll', async () => {
    renderAuth('/sign-in', jsonResponse({ username: 'ana', next: 'enroll' }), {
      stage: 'password_ok',
      username: 'ana',
      enrolled: false,
    })

    await fillAndSubmit('Continue', 'ana', 'correct horse')

    expect(await screen.findByText('Now at /enroll')).toBeInTheDocument()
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
  it('registers and goes to enroll', async () => {
    const fetchMock = renderAuth(
      '/register',
      jsonResponse({ username: 'new_user', next: 'enroll' }, 201),
      { stage: 'password_ok', username: 'new_user', enrolled: false },
    )

    await fillAndSubmit('Create account', 'new_user', 'long enough pw')

    expect(await screen.findByText('Now at /enroll')).toBeInTheDocument()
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
