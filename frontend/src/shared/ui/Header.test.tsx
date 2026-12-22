import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { stubApi } from '../../test/stubApi'
import { SessionProvider } from '../session/SessionProvider'
import { Header } from './Header'

function renderHeader(
  stage: string,
  mode: 'public' | 'pending' | 'app',
  enrolled = true,
  entry = '/start',
) {
  stubApi(stage, { enrolled })

  render(
    <MemoryRouter initialEntries={[entry]}>
      <SessionProvider>
        <Routes>
          <Route path={entry} element={<Header mode={mode} />} />
          <Route path="/" element={<h1>Landing</h1>} />
          <Route path="/profile" element={<h1>Profile</h1>} />
        </Routes>
      </SessionProvider>
    </MemoryRouter>,
  )
}

afterEach(() => {
  localStorage.clear()
  document.documentElement.dataset.theme = 'vscode-dark'
})

describe('Header logo', () => {
  it('goes to the landing page when signed out', async () => {
    renderHeader('anonymous', 'public')
    const user = userEvent.setup()

    await user.click(await screen.findByRole('link', { name: 'KineType home' }))

    expect(screen.getByRole('heading', { name: 'Landing' })).toBeInTheDocument()
  })

  it('goes to the profile when the typing check is passed', async () => {
    renderHeader('verified', 'app')
    const user = userEvent.setup()

    await user.click(await screen.findByRole('link', { name: 'KineType home' }))

    expect(screen.getByRole('heading', { name: 'Profile' })).toBeInTheDocument()
  })

  it('goes back to the challenge while the typing check is pending', async () => {
    renderHeader('password_ok', 'pending')

    expect(await screen.findByRole('link', { name: 'KineType home' })).toHaveAttribute(
      'href',
      '/challenge',
    )
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
  })

  it('goes back to enrollment while the profile is not built', async () => {
    renderHeader('password_ok', 'app', false)

    expect(await screen.findByRole('link', { name: 'KineType home' })).toHaveAttribute(
      'href',
      '/enroll',
    )
  })

  it('is not a link while the session is loading', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => {})),
    )
    render(
      <MemoryRouter>
        <SessionProvider>
          <Header mode="public" />
        </SessionProvider>
      </MemoryRouter>,
    )

    expect(screen.queryByRole('link', { name: 'KineType home' })).not.toBeInTheDocument()
  })
})

describe('Header on public pages', () => {
  it('shows sign in and get started when signed out', async () => {
    renderHeader('anonymous', 'public')

    expect(await screen.findByRole('link', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Get started' })).toBeInTheDocument()
  })

  it('lets a signed-out visitor pick a theme grouped by Dark and Light', async () => {
    renderHeader('anonymous', 'public')
    const user = userEvent.setup()

    const select = await screen.findByRole('combobox', { name: 'Theme' })
    const groups = within(select).getAllByRole('group')

    expect(groups.map((group) => group.getAttribute('label'))).toEqual(['Dark', 'Light'])
    expect(select).toHaveValue('vscode-dark')

    await user.selectOptions(select, 'Catppuccin Latte')

    expect(document.documentElement.dataset.theme).toBe('catppuccin-latte')
    expect(localStorage.getItem('kinetype-theme')).toBe('catppuccin-latte')
    expect(select).toHaveValue('catppuccin-latte')
  })

  it('shows the account menu and not the theme select when signed in', async () => {
    renderHeader('verified', 'public')

    await screen.findByRole('button', { name: 'Account menu for nadia' })

    expect(screen.queryByRole('combobox', { name: 'Theme' })).not.toBeInTheDocument()
  })

  it('shows the account menu instead when the typing check is passed', async () => {
    renderHeader('verified', 'public')

    expect(
      await screen.findByRole('button', { name: 'Account menu for nadia' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Get started' })).not.toBeInTheDocument()
  })

  it('shows the pending header when the password is accepted', async () => {
    renderHeader('password_ok', 'public')

    expect(await screen.findByText('Signing in as nadia')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument()
  })

  it('shows neither while the session is loading', () => {
    renderHeader('anonymous', 'public')

    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument()
  })

  it('hides get started on the register page', async () => {
    renderHeader('anonymous', 'public', true, '/register')

    expect(await screen.findByRole('link', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Get started' })).not.toBeInTheDocument()
  })

  it('hides sign in on the sign-in page', async () => {
    renderHeader('anonymous', 'public', true, '/sign-in')

    expect(await screen.findByRole('link', { name: 'Get started' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument()
  })
})
