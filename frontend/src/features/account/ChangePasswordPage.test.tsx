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
  it('changes the password and shows the notice on settings', async () => {
    const fetchMock = renderPage()

    expect(await screen.findByRole('link', { name: 'Keep my password' })).toHaveAttribute(
      'href',
      '/settings',
    )

    await fillAndSubmit()

    const notice = await screen.findByText(
      'Your password is changed. Your other devices are signed out.',
    )
    expect(notice).toHaveAttribute('role', 'status')
    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument()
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

  it('shows wrong password on 422 for a short current password', async () => {
    renderPage({}, jsonResponse({ detail: [{ msg: 'too short' }] }, 422))

    await fillAndSubmit('abc')

    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong password')
    expect(screen.getByLabelText('Current password')).toHaveAccessibleDescription('Wrong password')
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

  it('validates empty current password, new password length, and repeat password on submit', async () => {
    const fetchMock = renderPage()
    const user = userEvent.setup()

    const currentInput = await screen.findByLabelText('Current password')
    await user.click(screen.getByRole('button', { name: 'Change password' }))

    expect(currentInput).toHaveFocus()
    expect(currentInput).toHaveAccessibleDescription('Enter your current password.')
    expect(screen.getByLabelText('New password')).toHaveAccessibleDescription(
      'Use at least 8 characters.',
    )
    expect(screen.getByLabelText('Repeat new password')).toHaveAccessibleDescription(
      'Type the same password again.',
    )
    expect(fetchMock).not.toHaveBeenCalledWith('/api/account/password', expect.anything())
  })

  it('refuses a new password of 129 characters without cutting it', async () => {
    const fetchMock = renderPage()
    const user = userEvent.setup()
    const longPassword = 'a'.repeat(129)

    await user.type(await screen.findByLabelText('Current password'), 'correct horse')
    await user.click(screen.getByLabelText('New password'))
    await user.paste(longPassword)
    await user.click(screen.getByLabelText('Repeat new password'))
    await user.paste(longPassword)
    await user.click(screen.getByRole('button', { name: 'Change password' }))

    expect(screen.getByLabelText('New password')).toHaveValue(longPassword)
    expect(screen.getByLabelText('New password')).toHaveAccessibleDescription(
      'Use at most 128 characters.',
    )
    expect(screen.getByLabelText('New password')).toHaveFocus()
    expect(fetchMock).not.toHaveBeenCalledWith('/api/account/password', expect.anything())
  })

  it('clears the 403 error on current password when the field changes', async () => {
    renderPage({}, jsonResponse({ detail: 'Wrong password' }, 403))
    const user = userEvent.setup()

    await fillAndSubmit('wrong horse')

    const currentInput = await screen.findByLabelText('Current password')
    expect(currentInput).toHaveAccessibleDescription('Wrong password')

    await user.type(currentInput, 'x')

    expect(currentInput).toHaveAccessibleDescription('')
  })

  it('toggles each password field visibility and hides them again after sending', async () => {
    renderPage()
    const user = userEvent.setup()

    const currentInput = await screen.findByLabelText('Current password')
    const newInput = screen.getByLabelText('New password')
    const repeatInput = screen.getByLabelText('Repeat new password')

    const showCurrent = screen.getByRole('button', { name: 'Show current password' })
    const showNew = screen.getByRole('button', { name: 'Show new password' })
    const showRepeat = screen.getByRole('button', { name: 'Show repeat new password' })

    await user.click(showCurrent)
    await user.click(showNew)
    await user.click(showRepeat)

    expect(currentInput).toHaveAttribute('type', 'text')
    expect(newInput).toHaveAttribute('type', 'text')
    expect(repeatInput).toHaveAttribute('type', 'text')
    expect(screen.getByRole('button', { name: 'Hide current password' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hide new password' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hide repeat new password' })).toBeInTheDocument()
  })

  it('hides password fields again after sending even if the server rejects', async () => {
    renderPage({}, jsonResponse({ detail: 'Wrong password' }, 403))
    const user = userEvent.setup()

    const currentInput = await screen.findByLabelText('Current password')
    await user.click(screen.getByRole('button', { name: 'Show current password' }))
    expect(currentInput).toHaveAttribute('type', 'text')

    await fillAndSubmit('wrong horse')

    await screen.findByText('Wrong password')
    expect(currentInput).toHaveAttribute('type', 'password')
    expect(screen.getByRole('button', { name: 'Show current password' })).toBeInTheDocument()
  })
})
