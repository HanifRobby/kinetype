import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { SessionProvider } from '../shared/session/SessionProvider'
import { AppRoutes } from './routes'

function renderAt(path: string, stage: string) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (requestPath: string) =>
      requestPath === '/api/session'
        ? new Response(JSON.stringify({ stage, username: 'ana', enrolled: true }))
        : new Response(null, { status: 500 }),
    ),
  )

  render(
    <MemoryRouter initialEntries={[path]}>
      <SessionProvider>
        <AppRoutes />
      </SessionProvider>
    </MemoryRouter>,
  )
}

describe('AppRoutes', () => {
  it('renders landing page at root', async () => {
    renderAt('/', 'anonymous')

    expect(
      await screen.findByRole('heading', { name: 'Your password, plus the way you type.' }),
    ).toBeInTheDocument()
  })

  it.each([
    ['/sign-in', 'Sign in'],
    ['/register', 'Create your account'],
    ['/enroll', 'Build your typing profile'],
    ['/challenge', "Confirm it's you"],
    ['/result/7', "Confirm it's you"],
    ['/profile', 'Your typing profile'],
  ])('renders the page at %s for a verified user', async (path, heading) => {
    renderAt(path, 'verified')

    expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument()
  })

  it('sends an anonymous user from a guarded page to sign in', async () => {
    renderAt('/profile', 'anonymous')

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
  })
})
