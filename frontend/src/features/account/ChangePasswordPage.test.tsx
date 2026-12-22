import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../../app/routes'
import type { SessionView } from '../../shared/api/types'
import { SessionProvider } from '../../shared/session/SessionProvider'
import { verifiedSession } from '../../test/pageHelpers'
import { jsonResponse } from '../../test/stubApi'

function renderPage(
  session: Partial<SessionView> = {},
  passwordResponse = new Response(null, { status: 204 }),
) {
  const fetchMock = vi.fn(async (requestPath: string) => {
    if (requestPath === '/api/session') {
      return jsonResponse({ ...verifiedSession, ...session })
    }

    if (requestPath === '/api/account/password') {
      return passwordResponse
    }

    if (requestPath === '/api/me') {
      return jsonResponse({
        username: 'nadia',
        threshold: 0.71,
        profile_pairs: 200,
        enrolled_at: '2026-12-08T12:00:00Z',
        attempts_total: 0,
        week_checks: 0,
        week_verified: 0,
        history_limit: 2000,
      })
    }

    if (
      requestPath === '/api/attempts' ||
      requestPath === '/api/trend' ||
      requestPath === '/api/inspect/samples'
    ) {
      return jsonResponse([])
    }

    if (requestPath === '/api/adaptive') {
      return jsonResponse({
        learn_from_verified: false,
        window_size: 15,
        enrollment_count: 5,
        learned_count: 0,
        active_count: 5,
        current_threshold: 0.71,
        profile_pairs: 200,
        changes: [],
      })
    }

    return jsonResponse({ detail: 'Server error' }, 500)
  })
  vi.stubGlobal('fetch', fetchMock)

  render(
    <MemoryRouter initialEntries={['/change-password']}>
      <SessionProvider>
        <AppRoutes />
      </SessionProvider>
    </MemoryRouter>,
  )

  return fetchMock
}

async function fillAndSubmit(
  currentPassword = 'correct horse',
  newPassword = 'new correct horse',
  repeatPassword = newPassword,
) {
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('Current password'), currentPassword)
  await user.type(screen.getByLabelText('New password'), newPassword)
  await user.type(screen.getByLabelText('Repeat new password'), repeatPassword)
  await user.click(screen.getByRole('button', { name: 'Change password' }))
}

describe('ChangePasswordPage', () => {
  it('changes the password and shows the notice on the profile page', async () => {
    const fetchMock = renderPage()

    await fillAndSubmit()

    const notice = await screen.findByText(
      'Your password is changed. Your other devices are signed out.',
    )
    expect(notice).toHaveAttribute('role', 'status')
    expect(screen.getByRole('heading', { name: 'Your typing profile' })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/account/password',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          current_password: 'correct horse',
          new_password: 'new correct horse',
        }),
      }),
    )
  })

  it('shows a mismatch error at the third field and sends nothing', async () => {
    const fetchMock = renderPage()

    await fillAndSubmit('correct horse', 'new correct horse', 'other new horse')

    expect(await screen.findByRole('alert')).toHaveTextContent('The passwords do not match.')
    expect(screen.getByLabelText('Repeat new password')).toHaveAccessibleDescription(
      'The passwords do not match.',
    )
    expect(fetchMock).not.toHaveBeenCalledWith('/api/account/password', expect.anything())
  })

  it('shows a wrong current password under the first field', async () => {
    renderPage({}, jsonResponse({ detail: 'Wrong password' }, 403))

    await fillAndSubmit('wrong horse')

    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong password')
    expect(screen.getByLabelText('Current password')).toHaveAccessibleDescription('Wrong password')
    expect(screen.getByRole('button', { name: 'Change password' })).toBeEnabled()
  })

  it('shows how long to wait after too many tries', async () => {
    renderPage({}, jsonResponse({ detail: 'Too many tries. Try again in 5 min.' }, 429))

    await fillAndSubmit()

    expect(await screen.findByRole('alert')).toHaveTextContent('Try again in 5 min.')
  })

  it('shows a generic message on other errors', async () => {
    renderPage({}, jsonResponse({ detail: 'boom' }, 500))

    await fillAndSubmit()

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong')
  })

  it('requires a verified session', async () => {
    renderPage({ stage: 'password_ok' })

    expect(await screen.findByRole('heading', { name: "Confirm it's you" })).toBeInTheDocument()
  })
})
