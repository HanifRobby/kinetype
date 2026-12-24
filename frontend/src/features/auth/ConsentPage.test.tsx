import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../../app/routes'
import type { SessionView } from '../../shared/api/types'
import { SessionProvider } from '../../shared/session/SessionProvider'
import { passwordSession, verifiedSession } from '../../test/pageHelpers'
import { jsonResponse } from '../../test/stubApi'
import { PRIVACY_VERSION } from './privacyVersion'

const outdated = 'Reload the page, read the new text about your data, then agree.'

function renderApp(
  path: string,
  session: SessionView = passwordSession,
  consentResponse = new Response(null, { status: 204 }),
) {
  let current: SessionView = { ...session, public: true, consent_required: true }
  const fetchMock = vi.fn(async (requestPath: string) => {
    if (requestPath === '/api/session') {
      return jsonResponse(current)
    }

    if (requestPath === '/api/consent') {
      if (consentResponse.ok) {
        current = { ...current, consent_required: false }
      }

      return consentResponse
    }

    if (requestPath === '/api/logout') {
      return new Response(null, { status: 204 })
    }

    return jsonResponse({ detail: 'Server error' }, 500)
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

function consentHeading() {
  return screen.findByRole('heading', { name: 'Agree to the stored data' })
}

describe('ConsentPage', () => {
  it.each([
    ['/sign-in', passwordSession],
    ['/challenge', passwordSession],
    ['/enroll', { ...passwordSession, enrolled: false }],
    ['/settings', passwordSession],
    ['/profile', verifiedSession],
    ['/someone-else', verifiedSession],
  ])('asks for consent before %s', async (path, session) => {
    renderApp(path, session)

    expect(await consentHeading()).toBeInTheDocument()
  })

  it('links to the text and offers both ways out', async () => {
    renderApp('/consent')
    await consentHeading()

    const link = screen.getByRole('link', { name: /How your data is used/ })
    expect(link).toHaveAttribute('href', '/privacy')
    expect(link).toHaveAttribute('target', '_blank')
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Delete account' })).toHaveAttribute(
      'href',
      '/delete-account',
    )
  })

  it('sends the version of the text and continues to the typing check', async () => {
    const fetchMock = renderApp('/consent')
    await consentHeading()

    await userEvent.click(screen.getByRole('button', { name: 'Agree and continue' }))

    expect(await screen.findByRole('heading', { name: "Confirm it's you" })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/consent',
      expect.objectContaining({ body: JSON.stringify({ consent_version: PRIVACY_VERSION }) }),
    )
  })

  it('shows the server message when the text is outdated', async () => {
    renderApp('/consent', passwordSession, jsonResponse({ detail: outdated }, 400))
    await consentHeading()

    await userEvent.click(screen.getByRole('button', { name: 'Agree and continue' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(outdated)
  })

  it('signs out without agreeing', async () => {
    const fetchMock = renderApp('/consent')
    await consentHeading()

    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }))

    expect(fetchMock).toHaveBeenCalledWith('/api/logout', expect.anything())
    expect(fetchMock).not.toHaveBeenCalledWith('/api/consent', expect.anything())
  })

  it('opens account deletion without agreeing', async () => {
    renderApp('/consent')
    await consentHeading()

    await userEvent.click(screen.getByRole('link', { name: 'Delete account' }))

    expect(await screen.findByRole('heading', { name: 'Delete your account' })).toBeInTheDocument()
  })
})
