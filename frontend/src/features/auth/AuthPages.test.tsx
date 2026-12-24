import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, type InitialEntry } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { SessionProvider } from '../../shared/session/SessionProvider'
import { anonymousSession } from '../../shared/session/useSession'
import { jsonResponse } from '../../test/stubApi'
import { PRIVACY_VERSION } from './privacyVersion'
import { RegisterPage } from './RegisterPage'
import { SignInPage } from './SignInPage'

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

async function fillSignInAndSubmit(username: string, password: string) {
  const user = userEvent.setup()
  await user.type(screen.getByLabelText('Username'), username)
  await user.type(screen.getByLabelText('Password'), password)
  await user.click(screen.getByRole('button', { name: 'Continue' }))
}

async function fillRegisterAndSubmit(
  username: string,
  password: string,
  repeatPassword = password,
  inviteCode?: string,
) {
  const user = userEvent.setup()
  await user.type(screen.getByLabelText('Username'), username)
  await user.type(screen.getByLabelText('Password'), password)
  await user.type(screen.getByLabelText('Repeat password'), repeatPassword)
  if (inviteCode !== undefined) {
    await user.type(screen.getByLabelText('Invite code'), inviteCode)
  }
  await user.click(screen.getByRole('button', { name: 'Create account' }))
}

describe('SignInPage', () => {
  it('sign in posts the credentials and refreshes the session', async () => {
    const fetchMock = renderAuth('/sign-in', jsonResponse({ username: 'ana', next: 'challenge' }), {
      stage: 'password_ok',
      username: 'ana',
      enrolled: true,
      registration_requires_invite: false,
      public: false,
      consent_required: false,
    })

    await fillSignInAndSubmit('ana', 'correct horse')

    await vi.waitFor(() => expect(sessionRequests(fetchMock)).toBe(2))
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/login',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ username: 'ana', password: 'correct horse' }),
      }),
    )
  })

  it('shows wrong credentials under the password field on 401 and clears on change', async () => {
    renderAuth('/sign-in', jsonResponse({ detail: 'Wrong username or password' }, 401))
    const user = userEvent.setup()

    await fillSignInAndSubmit('ana', 'wrong one')

    expect(await screen.findByText('Wrong username or password')).toBeInTheDocument()
    const passwordInput = screen.getByLabelText('Password')
    expect(passwordInput).toHaveAccessibleDescription('Wrong username or password')

    await user.type(passwordInput, 'x')

    expect(passwordInput).toHaveAccessibleDescription('')
  })

  it('shows wrong credentials under the password field on 422', async () => {
    renderAuth('/sign-in', jsonResponse({ detail: [{ msg: 'too short' }] }, 422))

    await fillSignInAndSubmit('Nadia', 'abc')

    expect(await screen.findByText('Wrong username or password')).toBeInTheDocument()
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription(
      'Wrong username or password',
    )
  })

  it('shows a generic message on other errors', async () => {
    renderAuth('/sign-in', jsonResponse({ detail: 'boom' }, 500))

    await fillSignInAndSubmit('ana', 'correct horse')

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong')
  })

  it('shows a readable message when sign-in is rate limited', async () => {
    renderAuth('/sign-in', jsonResponse({ detail: 'Too many requests' }, 429))

    await fillSignInAndSubmit('ana', 'correct horse')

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

    await fillSignInAndSubmit('ana', 'wrong one')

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

  it('validates empty username and password on submit and focuses the first wrong field', async () => {
    const fetchMock = renderAuth('/sign-in', jsonResponse({}))
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Continue' }))

    expect(screen.getByLabelText('Username')).toHaveFocus()
    expect(screen.getByLabelText('Username')).toHaveAccessibleDescription('Enter your username.')
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription('Enter your password.')
    expect(fetchMock).not.toHaveBeenCalledWith('/api/login', expect.anything())

    await user.type(screen.getByLabelText('Username'), 'ana')
    await user.click(screen.getByRole('button', { name: 'Continue' }))

    expect(screen.getByLabelText('Password')).toHaveFocus()
    expect(screen.getByLabelText('Username')).toHaveAccessibleDescription('')
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription('Enter your password.')
    expect(fetchMock).not.toHaveBeenCalledWith('/api/login', expect.anything())
  })

  it('toggles password visibility with the eye button without submitting and hides after sending', async () => {
    const fetchMock = renderAuth(
      '/sign-in',
      jsonResponse({ detail: 'Wrong username or password' }, 401),
    )
    const user = userEvent.setup()

    const passwordInput = screen.getByLabelText('Password')
    await user.click(screen.getByRole('button', { name: 'Show password' }))

    expect(passwordInput).toHaveAttribute('type', 'text')
    expect(screen.getByRole('button', { name: 'Hide password' })).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalledWith('/api/login', expect.anything())

    await fillSignInAndSubmit('ana', 'wrong one')

    await screen.findByText('Wrong username or password')
    expect(passwordInput).toHaveAttribute('type', 'password')
    expect(screen.getByRole('button', { name: 'Show password' })).toBeInTheDocument()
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

    await fillRegisterAndSubmit('new_user', 'long enough pw', 'long enough pw', 'friends-only')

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

  it('links to the data page and needs consent on a public server', async () => {
    const fetchMock = renderAuth(
      '/register',
      jsonResponse({ username: 'new_user', next: 'enroll' }, 201),
      anonymousSession,
      true,
      true,
    )

    const consent = await screen.findByRole('checkbox', {
      name: 'I agree that this server stores my account and typing data.',
    })
    expect(consent).not.toBeChecked()

    const dataLink = screen.getByRole('link', { name: /How your data is used/ })
    expect(dataLink).toHaveAttribute('href', '/privacy')
    expect(dataLink).toHaveAttribute('target', '_blank')
    expect(dataLink).toHaveAccessibleName('How your data is used (opens in a new tab)')

    await userEvent.click(consent)
    await fillRegisterAndSubmit('new_user', 'long enough pw', 'long enough pw', 'friends-only')

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/register',
      expect.objectContaining({
        body: JSON.stringify({
          username: 'new_user',
          password: 'long enough pw',
          invite_code: 'friends-only',
          consent_version: PRIVACY_VERSION,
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

  it('does not send a sign-up without consent on a public server and focuses the box', async () => {
    const fetchMock = renderAuth('/register', jsonResponse({}), anonymousSession, true, true)
    const consent = await screen.findByRole('checkbox', { name: /I agree/ })

    await fillRegisterAndSubmit('new_user', 'long enough pw', 'long enough pw', 'friends-only')

    expect(fetchMock).not.toHaveBeenCalledWith('/api/register', expect.anything())
    expect(consent).toHaveFocus()
    expect(consent).toHaveAccessibleDescription('Tick the box to create an account.')
  })

  it('shows the server message when consent is missing', async () => {
    renderAuth(
      '/register',
      jsonResponse({ detail: 'Agree to the stored data to create an account' }, 400),
    )

    await fillRegisterAndSubmit('new_user', 'long enough pw')

    expect(await screen.findByRole('alert')).toHaveTextContent('Agree to the stored data')
  })

  it('keeps the local sign-up without a consent question or invite field', async () => {
    const fetchMock = renderAuth('/register', jsonResponse({}, 201))

    await fillRegisterAndSubmit('new_user', 'long enough pw')

    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Invite code')).not.toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/register',
      expect.objectContaining({
        body: JSON.stringify({ username: 'new_user', password: 'long enough pw' }),
      }),
    )
  })

  it('shows the invite rejection at the invite field, focuses it, and clears on change', async () => {
    renderAuth(
      '/register',
      jsonResponse({ detail: 'A valid invite code is required' }, 403),
      anonymousSession,
      true,
    )
    const user = userEvent.setup()

    await fillRegisterAndSubmit('new_user', 'long enough pw', 'long enough pw', 'wrong-code')

    const inviteInput = await screen.findByLabelText('Invite code')
    expect(inviteInput).toHaveAccessibleDescription('This code is not valid. Check it again.')
    expect(inviteInput).toHaveFocus()
    expect(inviteInput).toHaveAttribute('aria-invalid', 'true')

    await user.type(inviteInput, 'x')

    expect(inviteInput).toHaveAccessibleDescription('')
    expect(inviteInput).not.toHaveAttribute('aria-invalid')
  })

  it('shows a readable message directly above the button when registration is rate limited', async () => {
    renderAuth(
      '/register',
      jsonResponse({ detail: 'Too many requests' }, 429),
      anonymousSession,
      true,
    )

    await fillRegisterAndSubmit('new_user', 'long enough pw', 'long enough pw', 'friends-only')

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Too many requests')
    const button = screen.getByRole('button', { name: 'Create account' })
    expect(alert.compareDocumentPosition(button)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(screen.getByLabelText('Invite code').compareDocumentPosition(alert)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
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
        consent_required: false,
      },
    )

    await fillRegisterAndSubmit('new_user', 'long enough pw')

    await vi.waitFor(() => expect(sessionRequests(fetchMock)).toBe(2))
    expect(screen.queryByLabelText('Invite code')).not.toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/register',
      expect.objectContaining({ method: 'POST' }),
    )
  })

  it('shows username taken under the username field on 409, focuses it, and clears on change', async () => {
    renderAuth('/register', jsonResponse({ detail: 'Username is taken' }, 409))
    const user = userEvent.setup()

    await fillRegisterAndSubmit('new_user', 'long enough pw')

    const usernameInput = await screen.findByLabelText('Username')
    expect(usernameInput).toHaveAccessibleDescription('This username is taken. Choose another one.')
    expect(usernameInput).toHaveFocus()
    expect(usernameInput).toHaveAttribute('aria-invalid', 'true')

    await user.type(usernameInput, '2')

    expect(usernameInput).toHaveAccessibleDescription('')
    expect(usernameInput).not.toHaveAttribute('aria-invalid')
  })

  it('shows a generic message on a 422', async () => {
    renderAuth('/register', jsonResponse({ detail: [{ msg: 'too short' }] }, 422))

    await fillRegisterAndSubmit('new_user', 'long enough pw')

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong. Try again.')
  })

  it('links back to sign in', () => {
    renderAuth('/register', jsonResponse({}))

    expect(within(screen.getByRole('main')).getByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'href',
      '/sign-in',
    )
  })

  it('shows no messages when untouched, shows rule in focus, error after leaving, and clears while typing', async () => {
    renderAuth('/register', jsonResponse({}))
    const user = userEvent.setup()

    const usernameInput = screen.getByLabelText('Username')
    const passwordInput = screen.getByLabelText('Password')
    const repeatInput = screen.getByLabelText('Repeat password')

    expect(usernameInput).toHaveAccessibleDescription('')
    expect(passwordInput).toHaveAccessibleDescription('')
    expect(repeatInput).toHaveAccessibleDescription('')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    await user.click(usernameInput)
    expect(usernameInput).toHaveAccessibleDescription('Use 3 to 32 characters: a–z, 0–9 or _')
    expect(usernameInput).not.toHaveAttribute('aria-invalid')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    await user.type(usernameInput, 'na')
    expect(usernameInput).toHaveAccessibleDescription('Use 3 to 32 characters: a–z, 0–9 or _')
    expect(usernameInput).not.toHaveAttribute('aria-invalid')

    await user.tab()
    expect(usernameInput).toHaveAccessibleDescription('Use 3 to 32 characters: a–z, 0–9 or _')
    expect(usernameInput).toHaveAttribute('aria-invalid', 'true')
    const alertNode = screen.getByRole('alert')
    expect(alertNode).toHaveTextContent('Use 3 to 32 characters: a–z, 0–9 or _')

    await user.type(usernameInput, '!')
    expect(screen.getByRole('alert')).toBe(alertNode)

    await user.type(usernameInput, '{backspace}d')
    expect(usernameInput).toHaveAccessibleDescription('')
    expect(usernameInput).not.toHaveAttribute('aria-invalid')
  })

  it('shows all rule messages on invalid submit and focuses the first wrong field', async () => {
    const fetchMock = renderAuth('/register', jsonResponse({}), anonymousSession, true, true)
    const user = userEvent.setup()
    await screen.findByLabelText('Invite code')

    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(fetchMock).not.toHaveBeenCalledWith('/api/register', expect.anything())
    expect(screen.getByLabelText('Username')).toHaveFocus()
    expect(screen.getByLabelText('Username')).toHaveAccessibleDescription(
      'Use 3 to 32 characters: a–z, 0–9 or _',
    )
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription(
      'Use at least 8 characters.',
    )
    expect(screen.getByLabelText('Repeat password')).toHaveAccessibleDescription(
      'Type the same password again.',
    )
    expect(screen.getByLabelText('Invite code')).toHaveAccessibleDescription(
      'Enter the code you received.',
    )
    expect(screen.getByRole('checkbox', { name: /I agree/ })).toHaveAccessibleDescription(
      'Tick the box to create an account.',
    )

    await user.type(screen.getByLabelText('Username'), 'nadia')
    await user.type(screen.getByLabelText('Password'), 'long enough pw')
    await user.type(screen.getByLabelText('Repeat password'), 'different pw')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(screen.getByLabelText('Repeat password')).toHaveFocus()
    expect(screen.getByLabelText('Repeat password')).toHaveAccessibleDescription(
      'The passwords do not match.',
    )
    expect(fetchMock).not.toHaveBeenCalledWith('/api/register', expect.anything())
  })

  it('re-checks the repeat field when password changes after repeat was left', async () => {
    renderAuth('/register', jsonResponse({}))
    const user = userEvent.setup()

    const passwordInput = screen.getByLabelText('Password')
    const repeatInput = screen.getByLabelText('Repeat password')

    await user.type(passwordInput, 'matcha-lat')
    await user.type(repeatInput, 'matcha-lat')
    await user.tab()

    expect(repeatInput).toHaveAccessibleDescription('')

    await user.type(passwordInput, 'te')

    expect(repeatInput).toHaveAccessibleDescription('The passwords do not match.')
    expect(repeatInput).toHaveAttribute('aria-invalid', 'true')
  })

  it('refuses a password of 129 characters with the message instead of cutting it', async () => {
    const fetchMock = renderAuth('/register', jsonResponse({}))
    const user = userEvent.setup()
    const longPassword = 'a'.repeat(129)

    await user.type(screen.getByLabelText('Username'), 'nadia')
    await user.click(screen.getByLabelText('Password'))
    await user.paste(longPassword)
    await user.click(screen.getByLabelText('Repeat password'))
    await user.paste(longPassword)
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(screen.getByLabelText('Password')).toHaveValue(longPassword)
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription(
      'Use at most 128 characters.',
    )
    expect(screen.getByLabelText('Password')).toHaveFocus()
    expect(fetchMock).not.toHaveBeenCalledWith('/api/register', expect.anything())
  })

  it('counts Unicode code points for the 128-character password limit', async () => {
    const fetchMock = renderAuth('/register', jsonResponse({}, 201))
    const user = userEvent.setup()
    const emojiPassword = '😀'.repeat(128)

    await user.type(screen.getByLabelText('Username'), 'nadia')
    await user.click(screen.getByLabelText('Password'))
    await user.paste(emojiPassword)
    await user.click(screen.getByLabelText('Repeat password'))
    await user.paste(emojiPassword)
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/register',
      expect.objectContaining({
        body: JSON.stringify({ username: 'nadia', password: emojiPassword }),
      }),
    )
  })

  it('does not truncate username with maxLength and shows the rule message', async () => {
    const fetchMock = renderAuth('/register', jsonResponse({}))
    const user = userEvent.setup()
    const longUsername = 'a'.repeat(33)

    await user.click(screen.getByLabelText('Username'))
    await user.paste(longUsername)
    await user.type(screen.getByLabelText('Password'), 'long enough pw')
    await user.type(screen.getByLabelText('Repeat password'), 'long enough pw')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(screen.getByLabelText('Username')).toHaveValue(longUsername)
    expect(screen.getByLabelText('Username')).toHaveAccessibleDescription(
      'Use 3 to 32 characters: a–z, 0–9 or _',
    )
    expect(fetchMock).not.toHaveBeenCalledWith('/api/register', expect.anything())
  })

  it('toggles password and repeat eye buttons without submitting and hides them after sending', async () => {
    const fetchMock = renderAuth('/register', jsonResponse({ detail: 'Username is taken' }, 409))
    const user = userEvent.setup()

    const passwordInput = screen.getByLabelText('Password')
    const repeatInput = screen.getByLabelText('Repeat password')

    await user.click(screen.getByRole('button', { name: 'Show password' }))
    await user.click(screen.getByRole('button', { name: 'Show repeat password' }))

    expect(passwordInput).toHaveAttribute('type', 'text')
    expect(repeatInput).toHaveAttribute('type', 'text')
    expect(screen.getByRole('button', { name: 'Hide password' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hide repeat password' })).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalledWith('/api/register', expect.anything())

    await fillRegisterAndSubmit('new_user', 'long enough pw')

    await screen.findByText('This username is taken. Choose another one.')
    expect(passwordInput).toHaveAttribute('type', 'password')
    expect(repeatInput).toHaveAttribute('type', 'password')
    expect(screen.getByRole('button', { name: 'Show password' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Show repeat password' })).toBeInTheDocument()
  })

  it('keeps focus on the input and avoids aria-invalid when clicking the eye button while typing', async () => {
    renderAuth('/register', jsonResponse({}))
    const user = userEvent.setup()

    const passwordInput = screen.getByLabelText('Password')
    await user.type(passwordInput, 'mat')
    await user.click(screen.getByRole('button', { name: 'Show password' }))

    expect(passwordInput).toHaveFocus()
    expect(passwordInput).toHaveAttribute('type', 'text')
    expect(passwordInput).not.toHaveAttribute('aria-invalid')
    expect(passwordInput).toHaveAccessibleDescription('Use at least 8 characters.')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('sets spellCheck false and autoCapitalize none on username and invite code', async () => {
    renderAuth('/register', jsonResponse({}), anonymousSession, true)

    const usernameInput = screen.getByLabelText('Username')
    const inviteInput = await screen.findByLabelText('Invite code')

    expect(usernameInput).toHaveAttribute('spellcheck', 'false')
    expect(usernameInput).toHaveAttribute('autocapitalize', 'none')
    expect(inviteInput).toHaveAttribute('spellcheck', 'false')
    expect(inviteInput).toHaveAttribute('autocapitalize', 'none')
  })
})
