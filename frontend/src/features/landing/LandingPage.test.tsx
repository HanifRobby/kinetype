import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { stubApi } from '../../test/stubApi'
import { SessionProvider } from '../../shared/session/SessionProvider'
import { LandingPage } from './LandingPage'

const setupNote = 'Takes about 3 minutes to set up. Works with any physical keyboard.'

function renderLanding(stage: string, options?: Parameters<typeof stubApi>[1]) {
  stubApi(stage, options)

  render(
    <MemoryRouter>
      <SessionProvider>
        <LandingPage />
      </SessionProvider>
    </MemoryRouter>,
  )
}

describe('LandingPage', () => {
  it('links the main calls to action to register and sign in', async () => {
    renderLanding('anonymous')
    await screen.findByRole('link', { name: 'Get started' })

    const main = within(screen.getByRole('main'))

    expect(main.getByRole('link', { name: 'Build your typing profile' })).toHaveAttribute(
      'href',
      '/register',
    )
    expect(main.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/sign-in')
    expect(main.getByRole('heading', { name: 'How it works' })).toBeInTheDocument()
  })

  it('shows the account menu and a profile call to action when the typing check is passed', async () => {
    renderLanding('verified')

    expect(
      await screen.findByRole('button', { name: 'Account menu for nadia' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Get started' })).not.toBeInTheDocument()

    const main = within(screen.getByRole('main'))

    expect(main.getByRole('link', { name: 'Go to your profile' })).toHaveAttribute(
      'href',
      '/profile',
    )
    expect(main.queryByRole('link', { name: 'Build your typing profile' })).not.toBeInTheDocument()
    expect(main.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument()
  })

  it('shows the setup note to signed-out visitors', async () => {
    renderLanding('anonymous')
    await screen.findByRole('link', { name: 'Get started' })

    expect(screen.getByText(setupNote)).toBeInTheDocument()
  })

  it('shows the invite setup note when registration requires an invite code', async () => {
    renderLanding('anonymous', { requiresInvite: true })
    await screen.findByRole('link', { name: 'Get started' })

    expect(
      screen.getByText(
        'You need an invite code to create an account. Setup takes about 3 minutes.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText(setupNote)).not.toBeInTheDocument()
  })

  it('uses shared storage copy and links to the privacy page', async () => {
    renderLanding('anonymous')
    await screen.findByRole('link', { name: 'Get started' })

    expect(
      screen.getByText(
        'Key timings and the sentences you type, on the server that runs this site. Your password is hashed with Argon2. The data is not shared.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText(/server you run/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Nothing is sent anywhere else/)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'How your data is used' })).toHaveAttribute(
      'href',
      '/privacy',
    )
  })

  it('shows no setup note once the typing check is passed', async () => {
    renderLanding('verified')
    await screen.findByRole('link', { name: 'Go to your profile' })

    expect(screen.queryByText(/Takes about 3 minutes/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Works with any physical keyboard/)).not.toBeInTheDocument()
  })

  it('tells a pending user without a profile how long setup takes', async () => {
    renderLanding('password_ok', { enrolled: false })

    expect(await screen.findByText('Takes about 3 minutes to set up.')).toBeInTheDocument()
    expect(screen.queryByText(/Works with any physical keyboard/)).not.toBeInTheDocument()
  })

  it('tells a pending user with a profile that one typing check is left', async () => {
    renderLanding('password_ok')

    expect(
      await screen.findByText('One typing check left to finish signing in.'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Takes about 3 minutes/)).not.toBeInTheDocument()
  })

  it('shows no call to action while the session is loading', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => {})),
    )
    render(
      <MemoryRouter>
        <SessionProvider>
          <LandingPage />
        </SessionProvider>
      </MemoryRouter>,
    )

    const main = within(screen.getByRole('main'))

    expect(main.queryByRole('link', { name: 'Build your typing profile' })).not.toBeInTheDocument()
    expect(main.queryByRole('link', { name: 'Go to your profile' })).not.toBeInTheDocument()
    expect(main.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument()
  })

  it('offers to continue signing in while the typing check is pending', async () => {
    renderLanding('password_ok')

    expect(await screen.findByText('Signing in as nadia')).toBeInTheDocument()

    const main = within(screen.getByRole('main'))

    expect(main.getByRole('link', { name: 'Continue signing in' })).toHaveAttribute(
      'href',
      '/challenge',
    )
    expect(main.queryByRole('link', { name: 'Build your typing profile' })).not.toBeInTheDocument()
    expect(main.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument()
  })
})
