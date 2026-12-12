import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { SessionProvider } from '../session/SessionProvider'
import { Header } from './Header'

function renderHeader(stage: string, mode: 'public' | 'pending' | 'app') {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string) =>
      path === '/api/session'
        ? new Response(JSON.stringify({ stage, username: 'nadia', enrolled: true }))
        : new Response(JSON.stringify({ username: 'nadia', enrolled_at: '2026-12-08T12:00:00Z' })),
    ),
  )

  render(
    <MemoryRouter initialEntries={['/start']}>
      <SessionProvider>
        <Routes>
          <Route path="/start" element={<Header mode={mode} />} />
          <Route path="/" element={<h1>Landing</h1>} />
          <Route path="/profile" element={<h1>Profile</h1>} />
        </Routes>
      </SessionProvider>
    </MemoryRouter>,
  )
}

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

  it('is not a link while the typing check is pending', async () => {
    renderHeader('password_ok', 'pending')

    expect(await screen.findByRole('button', { name: 'Cancel' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'KineType home' })).not.toBeInTheDocument()
  })

  it('is not a link while enrolling after the password step', async () => {
    renderHeader('password_ok', 'app')

    expect(
      await screen.findByRole('button', { name: 'Account menu for nadia' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'KineType home' })).not.toBeInTheDocument()
  })
})

describe('Header on public pages', () => {
  it('shows sign in and get started when signed out', async () => {
    renderHeader('anonymous', 'public')

    expect(await screen.findByRole('link', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Get started' })).toBeInTheDocument()
  })

  it('shows the account menu instead when the typing check is passed', async () => {
    renderHeader('verified', 'public')

    expect(
      await screen.findByRole('button', { name: 'Account menu for nadia' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Get started' })).not.toBeInTheDocument()
  })

  it('shows neither while the session is loading', () => {
    renderHeader('anonymous', 'public')

    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument()
  })
})
