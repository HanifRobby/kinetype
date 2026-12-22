import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { stubApi } from '../test/stubApi'
import { SessionProvider } from '../shared/session/SessionProvider'
import { AppRoutes } from './routes'

function renderAt(path: string, stage: string, options: Parameters<typeof stubApi>[1] = {}) {
  const fetchMock = stubApi(stage, { username: 'ana', profileStatus: 500, ...options })

  render(
    <MemoryRouter initialEntries={[path]}>
      <SessionProvider>
        <AppRoutes />
      </SessionProvider>
    </MemoryRouter>,
  )

  return fetchMock
}

describe('AppRoutes', () => {
  it('renders landing page at root', async () => {
    renderAt('/', 'anonymous')

    expect(
      await screen.findByRole('heading', { name: 'Your password, plus the way you type.' }),
    ).toBeInTheDocument()
  })

  it.each([
    ['/enroll', 'Build your typing profile'],
    ['/challenge', "Confirm it's you"],
    ['/result/7', "Confirm it's you"],
    ['/profile', 'Your typing profile'],
    ['/settings', 'Settings'],
  ])('renders the page at %s for a verified user', async (path, heading) => {
    renderAt(path, 'verified')

    expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument()
  })

  it.each([
    ['/sign-in', 'Sign in'],
    ['/register', 'Create your account'],
    ['/privacy', 'How your data is used'],
  ])('renders the page at %s for an anonymous user', async (path, heading) => {
    renderAt(path, 'anonymous')

    expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument()
  })

  it.each(['/sign-in', '/register'])(
    'sends a verified user from %s to the profile',
    async (path) => {
      renderAt(path, 'verified')

      expect(
        await screen.findByRole('heading', { name: 'Your typing profile' }),
      ).toBeInTheDocument()
      expect(screen.queryByLabelText('Password')).not.toBeInTheDocument()
    },
  )

  it.each(['/sign-in', '/register'])(
    'sends a user with a pending typing check from %s to the challenge',
    async (path) => {
      renderAt(path, 'password_ok')

      expect(await screen.findByRole('heading', { name: "Confirm it's you" })).toBeInTheDocument()
    },
  )

  it('sends a user without a typing profile from sign in to enrollment', async () => {
    renderAt('/sign-in', 'password_ok', { enrolled: false })

    expect(
      await screen.findByRole('heading', { name: 'Build your typing profile' }),
    ).toBeInTheDocument()
  })

  it('sends an anonymous user from a guarded page to sign in', async () => {
    renderAt('/profile', 'anonymous')

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
  })
})

describe('logo after sign in', () => {
  it('keeps the verified session and shows the profile without a new login', async () => {
    const fetchMock = renderAt('/sign-in', 'anonymous', { loginStage: 'verified' })
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText('Username'), 'ana')
    await user.type(screen.getByLabelText('Password'), 'correct horse')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(await screen.findByRole('link', { name: 'KineType home' }))

    expect(await screen.findByRole('heading', { name: 'Your typing profile' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Account menu for ana' })).toBeInTheDocument()
    expect(fetchMock.mock.calls.filter(([path]) => path === '/api/login')).toHaveLength(1)
  })
})
