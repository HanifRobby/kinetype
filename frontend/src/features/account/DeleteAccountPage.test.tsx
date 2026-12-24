import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../../app/routes'
import type { SessionView } from '../../shared/api/types'
import { SessionProvider } from '../../shared/session/SessionProvider'
import { verifiedSession } from '../../test/pageHelpers'
import { jsonResponse } from '../../test/stubApi'

const bothStepsNote =
  'To download your data, agree to the stored data and then pass the typing check. You can delete the account without doing either.'

function renderPage(
  session: Partial<SessionView> = {},
  deleteResponse = new Response(null, { status: 204 }),
  path = '/delete-account',
) {
  const fetchMock = vi.fn(async (requestPath: string) => {
    if (requestPath === '/api/session') {
      return jsonResponse({
        ...verifiedSession,
        registration_requires_invite: true,
        public: true,
        ...session,
      })
    }

    return requestPath === '/api/account/delete'
      ? deleteResponse
      : jsonResponse({ detail: 'Server error' }, 500)
  })
  vi.stubGlobal('fetch', fetchMock)

  render(
    <MemoryRouter initialEntries={[path]}>
      <SessionProvider>
        <AppRoutes />
      </SessionProvider>
    </MemoryRouter>,
  )

  return fetchMock
}

async function submitPassword(password = 'correct horse') {
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('Password'), password)
  await user.click(screen.getByRole('button', { name: 'Delete my account' }))
}

describe('DeleteAccountPage', () => {
  it('says that the delete is final, links back to settings, and offers the JSON download first', async () => {
    renderPage()

    const download = await screen.findByRole('button', { name: 'Download my data (JSON)' })

    expect(screen.getByText(/cannot be undone/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Keep my account' })).toHaveAttribute(
      'href',
      '/settings',
    )
    expect(download.compareDocumentPosition(screen.getByLabelText('Password'))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
  })

  it('deletes the account and says so on the sign-in page', async () => {
    const fetchMock = renderPage()

    await submitPassword()

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Your account is deleted.')
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/account/delete',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ password: 'correct horse' }),
      }),
    )
  })

  it('shows a wrong password under the field and stays on the page', async () => {
    renderPage({}, jsonResponse({ detail: 'Wrong password' }, 403))

    await submitPassword('wrong horse')

    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong password')
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription('Wrong password')
    expect(screen.getByRole('button', { name: 'Delete my account' })).toBeEnabled()
  })

  it('shows wrong password on 422 for a short password', async () => {
    renderPage({}, jsonResponse({ detail: [{ msg: 'too short' }] }, 422))

    await submitPassword('abc')

    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong password')
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription('Wrong password')
  })

  it('shows how long to wait after too many tries', async () => {
    renderPage({}, jsonResponse({ detail: 'Too many tries. Try again in 5 min.' }, 429))

    await submitPassword()

    expect(await screen.findByRole('alert')).toHaveTextContent('Try again in 5 min.')
  })

  it('shows a generic message on other errors', async () => {
    renderPage({}, jsonResponse({ detail: 'boom' }, 500))

    await submitPassword()

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong')
  })

  it('works before the typing check and explains how to download the data', async () => {
    renderPage({ stage: 'password_ok' })

    expect(await screen.findByLabelText('Password')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Download my data (JSON)' })).not.toBeInTheDocument()
    expect(screen.getByText(/pass the typing check/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Keep my account' })).toHaveAttribute(
      'href',
      '/challenge',
    )
  })

  it('names the server backups only on a public server', async () => {
    renderPage()

    expect(await screen.findByText(/backups for up to 8 days/)).toBeInTheDocument()
  })

  it('does not name server backups on a local server', async () => {
    renderPage({ public: false })

    expect(await screen.findByLabelText('Password')).toBeInTheDocument()
    expect(screen.queryByText(/backups/)).not.toBeInTheDocument()
  })

  it.each([
    ['/challenge', true],
    ['/enroll', false],
  ])('can be reached from %s without a verified session', async (path, enrolled) => {
    renderPage({ stage: 'password_ok', enrolled }, undefined, path)

    await userEvent.click(await screen.findByRole('link', { name: 'Delete my account' }))

    expect(await screen.findByRole('heading', { name: 'Delete your account' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Keep my account' })).toHaveAttribute('href', path)
  })

  it('links back to settings when reached from settings without a verified session', async () => {
    renderPage({ stage: 'password_ok', enrolled: false }, undefined, '/settings')

    await userEvent.click(await screen.findByRole('link', { name: 'Delete account' }))

    expect(await screen.findByRole('heading', { name: 'Delete your account' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Keep my account' })).toHaveAttribute(
      'href',
      '/settings',
    )
  })

  it('shows Enter your password. and focuses the field when submitted empty', async () => {
    const fetchMock = renderPage()
    const user = userEvent.setup()

    const passwordInput = await screen.findByLabelText('Password')
    await user.click(screen.getByRole('button', { name: 'Delete my account' }))

    expect(passwordInput).toHaveFocus()
    expect(passwordInput).toHaveAccessibleDescription('Enter your password.')
    expect(passwordInput).toHaveAttribute('aria-invalid', 'true')
    expect(fetchMock).not.toHaveBeenCalledWith('/api/account/delete', expect.anything())
  })

  it('clears the 403 error when the password field changes', async () => {
    renderPage({}, jsonResponse({ detail: 'Wrong password' }, 403))
    const user = userEvent.setup()

    await submitPassword('wrong horse')

    const passwordInput = await screen.findByLabelText('Password')
    expect(passwordInput).toHaveAccessibleDescription('Wrong password')

    await user.type(passwordInput, 'x')

    expect(passwordInput).toHaveAccessibleDescription('')
  })

  it('toggles the password eye button and hides the password again after sending', async () => {
    renderPage({}, jsonResponse({ detail: 'Wrong password' }, 403))
    const user = userEvent.setup()

    const passwordInput = await screen.findByLabelText('Password')
    await user.click(screen.getByRole('button', { name: 'Show password' }))

    expect(passwordInput).toHaveAttribute('type', 'text')
    expect(screen.getByRole('button', { name: 'Hide password' })).toBeInTheDocument()

    await submitPassword('wrong horse')

    await screen.findByText('Wrong password')
    expect(passwordInput).toHaveAttribute('type', 'password')
    expect(screen.getByRole('button', { name: 'Show password' })).toBeInTheDocument()
  })

  it('does not cut a password of 129 characters', async () => {
    const fetchMock = renderPage()
    const user = userEvent.setup()
    const longPassword = 'a'.repeat(129)

    await user.click(await screen.findByLabelText('Password'))
    await user.paste(longPassword)
    await user.click(screen.getByRole('button', { name: 'Delete my account' }))

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/account/delete',
      expect.objectContaining({
        body: JSON.stringify({ password: longPassword }),
      }),
    )
  })

  it('names both steps before a download for a person without consent', async () => {
    renderPage({ stage: 'password_ok', consent_required: true })

    expect(await screen.findByText(bothStepsNote)).toBeInTheDocument()
  })
})
