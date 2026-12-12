import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { SessionProvider } from '../shared/session/SessionProvider'
import { RequireStage } from './RequireStage'

function stubSession(session: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(session))),
  )
}

function renderGuarded(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <SessionProvider>
        <Routes>
          <Route path="/sign-in" element={<h1>Sign in</h1>} />
          <Route path="/enroll" element={<h1>Enroll</h1>} />
          <Route element={<RequireStage stage="password_ok" />}>
            <Route path="/challenge" element={<h1>Challenge</h1>} />
          </Route>
          <Route element={<RequireStage stage="verified" />}>
            <Route path="/profile" element={<h1>Profile</h1>} />
          </Route>
        </Routes>
      </SessionProvider>
    </MemoryRouter>,
  )
}

describe('RequireStage', () => {
  it('redirects anonymous user to sign in', async () => {
    stubSession({ stage: 'anonymous', username: null, enrolled: false })

    renderGuarded('/challenge')

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
  })

  it('renders the page when the stage is reached', async () => {
    stubSession({ stage: 'password_ok', username: 'ana', enrolled: true })

    renderGuarded('/challenge')

    expect(await screen.findByRole('heading', { name: 'Challenge' })).toBeInTheDocument()
  })

  it('lets a verified user through a password_ok guard', async () => {
    stubSession({ stage: 'verified', username: 'ana', enrolled: true })

    renderGuarded('/challenge')

    expect(await screen.findByRole('heading', { name: 'Challenge' })).toBeInTheDocument()
  })

  it('sends an enrolled password_ok user from profile to challenge', async () => {
    stubSession({ stage: 'password_ok', username: 'ana', enrolled: true })

    renderGuarded('/profile')

    expect(await screen.findByRole('heading', { name: 'Challenge' })).toBeInTheDocument()
  })

  it('sends a not enrolled password_ok user from profile to enroll', async () => {
    stubSession({ stage: 'password_ok', username: 'ana', enrolled: false })

    renderGuarded('/profile')

    expect(await screen.findByRole('heading', { name: 'Enroll' })).toBeInTheDocument()
  })
})
