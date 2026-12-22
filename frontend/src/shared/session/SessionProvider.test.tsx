import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, useNavigationType } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../api/client'
import { SessionProvider } from './SessionProvider'
import { useSession } from './useSession'

function SessionStatus() {
  const { session, loading, signOut } = useSession()
  const location = useLocation()
  const navigationType = useNavigationType()

  if (loading) {
    return null
  }

  return (
    <>
      <p>Stage: {session.stage}</p>
      <p>
        Server: {session.public ? 'public' : 'local'}, invite{' '}
        {session.registration_requires_invite ? 'needed' : 'not needed'}
      </p>
      <p>Path: {location.pathname}</p>
      <p>Navigation: {navigationType}</p>
      <button type="button" onClick={() => void signOut()}>
        Sign out
      </button>
    </>
  )
}

function renderWithSession() {
  render(
    <MemoryRouter initialEntries={['/home']}>
      <SessionProvider>
        <Routes>
          <Route path="/home" element={<SessionStatus />} />
          <Route path="/sign-in" element={<SessionStatus />} />
        </Routes>
      </SessionProvider>
    </MemoryRouter>,
  )
}

function stubResponses(...responses: Response[]) {
  const fetchMock = vi.fn()
  for (const response of responses) {
    fetchMock.mockResolvedValueOnce(response)
  }
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const verifiedSession = JSON.stringify({ stage: 'verified', username: 'ana', enrolled: true })

describe('SessionProvider', () => {
  it('loads the session on mount', async () => {
    const fetchMock = stubResponses(new Response(verifiedSession))

    renderWithSession()

    expect(await screen.findByText('Stage: verified')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('/api/session', expect.anything())
  })

  it('signs out by posting logout and clearing the session', async () => {
    const fetchMock = stubResponses(
      new Response(verifiedSession),
      new Response(null, { status: 204 }),
    )
    renderWithSession()
    await screen.findByText('Stage: verified')

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))

    expect(await screen.findByText('Stage: anonymous')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/logout',
      expect.objectContaining({ method: 'POST' }),
    )
  })

  it('keeps what the server asks at sign-up after a sign out', async () => {
    stubResponses(
      new Response(
        JSON.stringify({
          stage: 'verified',
          username: 'ana',
          enrolled: true,
          registration_requires_invite: true,
          public: true,
        }),
      ),
      new Response(null, { status: 204 }),
    )
    renderWithSession()
    await screen.findByText('Stage: verified')

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))

    expect(await screen.findByText('Stage: anonymous')).toBeInTheDocument()
    expect(screen.getByText('Server: public, invite needed')).toBeInTheDocument()
  })

  it('clears the session even when logout fails', async () => {
    stubResponses(
      new Response(verifiedSession),
      new Response(JSON.stringify({ detail: 'Server error' }), { status: 500 }),
    )
    renderWithSession()
    await screen.findByText('Stage: verified')

    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))

    expect(await screen.findByText('Stage: anonymous')).toBeInTheDocument()
  })

  it('clears the session and goes to sign in on any 401', async () => {
    stubResponses(
      new Response(verifiedSession),
      new Response(JSON.stringify({ detail: 'Not signed in' }), { status: 401 }),
    )
    renderWithSession()
    await screen.findByText('Stage: verified')

    await act(() => apiRequest('/api/me').catch(() => undefined))

    expect(screen.getByText('Stage: anonymous')).toBeInTheDocument()
    expect(screen.getByText('Path: /sign-in')).toBeInTheDocument()
    expect(screen.getByText('Navigation: REPLACE')).toBeInTheDocument()
  })
})
