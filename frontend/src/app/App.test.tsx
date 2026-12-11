import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { AppRoutes } from './routes'

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
  )
}

describe('AppRoutes', () => {
  it('renders landing page at root', () => {
    renderAt('/')

    expect(
      screen.getByRole('heading', { name: 'Your password, plus the way you type.' }),
    ).toBeInTheDocument()
  })

  it.each([
    ['/sign-in', 'Sign in'],
    ['/register', 'Create your account'],
    ['/enroll', 'Build your typing profile'],
    ['/challenge', "Confirm it's you"],
    ['/result/7', 'Result'],
    ['/profile', 'Your typing profile'],
  ])('renders the page at %s', (path, heading) => {
    renderAt(path)

    expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument()
  })
})
