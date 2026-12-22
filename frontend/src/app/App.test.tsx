import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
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

  it('shows the not-found page on an unknown address for a signed-out user', async () => {
    renderAt('/missing-page', 'anonymous')

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
    expect(screen.getByText('There is no page at this address.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to the start page' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument()
  })

  it('shows the not-found page on an unknown address for a signed-in user', async () => {
    renderAt('/missing-page', 'verified')

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to the start page' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('button', { name: 'Account menu for ana' })).toBeInTheDocument()
  })
})

describe('page titles and announcements', () => {
  it.each([
    ['/', 'anonymous', true, 'KineType'],
    ['/sign-in', 'anonymous', true, 'Sign in - KineType'],
    ['/register', 'anonymous', true, 'Create your account - KineType'],
    ['/privacy', 'anonymous', true, 'How your data is used - KineType'],
    ['/enroll', 'password_ok', false, 'Build your typing profile - KineType'],
    ['/challenge', 'password_ok', true, "Confirm it's you - KineType"],
    ['/result/7', 'verified', true, 'Check result - KineType'],
    ['/settings', 'verified', true, 'Settings - KineType'],
    ['/profile', 'verified', true, 'Your typing profile - KineType'],
    ['/change-password', 'verified', true, 'Change your password - KineType'],
    ['/delete-account', 'verified', true, 'Delete your account - KineType'],
    ['/rebuild-profile', 'verified', true, 'Rebuild your typing profile - KineType'],
    ['/lab', 'verified', true, 'Verifier lab - KineType'],
    ['/inspect/attempt/7', 'verified', true, 'Inspect keystrokes - KineType'],
    ['/someone-else', 'verified', true, 'Let someone else try - KineType'],
    ['/unknown-address', 'anonymous', true, 'Page not found - KineType'],
  ])('sets the title for %s', async (path, stage, enrolled, expectedTitle) => {
    renderAt(path, stage, { enrolled })

    await screen.findByRole('banner')
    expect(document.title).toBe(expectedTitle)
  })

  it('updates the title after a redirect', async () => {
    renderAt('/profile', 'anonymous')

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    expect(document.title).toBe('Sign in - KineType')
  })

  it('announces nothing on first load and announces once after a navigation', async () => {
    const user = userEvent.setup()
    renderAt('/', 'anonymous')

    const privacyLink = await screen.findByRole('link', { name: 'How your data is used' })
    const liveRegion = document.querySelector('[aria-live="polite"]')
    expect(liveRegion).toBeInTheDocument()
    expect(liveRegion).toHaveTextContent('')

    await user.click(privacyLink)

    expect(
      await screen.findByRole('heading', { name: 'How your data is used' }),
    ).toBeInTheDocument()
    expect(document.title).toBe('How your data is used - KineType')
    expect(liveRegion).toHaveTextContent('How your data is used')
  })

  it('scrolls to top on a new navigation', async () => {
    const scrollTo = vi.fn()
    vi.stubGlobal('scrollTo', scrollTo)
    const user = userEvent.setup()
    renderAt('/', 'anonymous')

    const privacyLink = await screen.findByRole('link', { name: 'How your data is used' })
    expect(scrollTo).not.toHaveBeenCalled()

    await user.click(privacyLink)
    await screen.findByRole('heading', { name: 'How your data is used' })

    expect(scrollTo).toHaveBeenCalledWith(0, 0)
  })
})

describe('skip link', () => {
  it.each([
    ['/', 'anonymous'],
    ['/sign-in', 'anonymous'],
    ['/settings', 'verified'],
    ['/unknown-address', 'anonymous'],
  ])('is the first Tab stop on %s and moves focus to main', async (path, stage) => {
    const user = userEvent.setup()
    renderAt(path, stage)

    await screen.findByRole('main')
    await user.tab()

    const skipLink = screen.getByRole('link', { name: 'Skip to the content' })
    expect(skipLink).toHaveFocus()

    await user.click(skipLink)
    expect(screen.getByRole('main')).toHaveFocus()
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
