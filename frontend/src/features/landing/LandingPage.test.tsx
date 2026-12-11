import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { SessionProvider } from '../../shared/session/SessionProvider'
import { LandingPage } from './LandingPage'

describe('LandingPage', () => {
  it('links the main calls to action to register and sign in', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ stage: 'anonymous', username: null, enrolled: false })),
      ),
    )

    render(
      <MemoryRouter>
        <SessionProvider>
          <LandingPage />
        </SessionProvider>
      </MemoryRouter>,
    )

    const main = within(screen.getByRole('main'))

    expect(main.getByRole('link', { name: 'Build your typing profile' })).toHaveAttribute(
      'href',
      '/register',
    )
    expect(main.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/sign-in')
    expect(main.getByRole('heading', { name: 'How it works' })).toBeInTheDocument()
  })
})
