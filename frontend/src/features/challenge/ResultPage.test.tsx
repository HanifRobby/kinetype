import { render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import type { AttemptResult, SessionView } from '../../shared/api/types'
import { SessionProvider } from '../../shared/session/SessionProvider'
import { ResultPage } from './ResultPage'

const passwordSession: SessionView = {
  stage: 'password_ok',
  username: 'ana',
  enrolled: true,
  registration_requires_invite: false,
}
const verifiedSession: SessionView = {
  stage: 'verified',
  username: 'ana',
  enrolled: true,
  registration_requires_invite: false,
}

const accepted: AttemptResult = {
  id: 7,
  created_at: '2026-12-11T10:00:00Z',
  score: 0.82,
  threshold: 0.71,
  accepted: true,
  label: 'owner',
  shared_pairs: 38,
  pairs_within_range: 31,
  pace_ratio: 1.02,
  pairs: [
    {
      pair_code: 'KeyT-KeyH',
      label: 't→h',
      you_ms: 112,
      usual_ms: 108,
      spread_ms: 12,
      distance: 0.4,
    },
    {
      pair_code: 'KeyI-KeyN',
      label: 'i→n',
      you_ms: 140,
      usual_ms: 118,
      spread_ms: 14,
      distance: 1.6,
    },
    {
      pair_code: 'KeyO-KeyN',
      label: 'o→n',
      you_ms: 90,
      usual_ms: 99,
      spread_ms: 13,
      distance: 0.1,
    },
    {
      pair_code: 'KeyA-KeyT',
      label: 'a→t',
      you_ms: 131,
      usual_ms: 126,
      spread_ms: 14,
      distance: 0.9,
    },
  ],
}

const rejected: AttemptResult = {
  ...accepted,
  score: 0.43,
  accepted: false,
  shared_pairs: 36,
  pairs_within_range: 14,
  pace_ratio: 1.35,
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status })
}

function PathProbe() {
  return <p>Now at {useLocation().pathname}</p>
}

type Setup = {
  session: SessionView
  state?: unknown
  attempt?: Response
}

function renderResult({ session, state, attempt }: Setup) {
  const fetchMock = vi.fn(async (path: string) => {
    if (path === '/api/session') {
      return jsonResponse(session)
    }

    return attempt ?? jsonResponse({}, 500)
  })
  vi.stubGlobal('fetch', fetchMock)

  render(
    <MemoryRouter initialEntries={[{ pathname: '/result/7', state }]}>
      <SessionProvider>
        <Routes>
          <Route path="/result/:attemptId" element={<ResultPage />} />
          <Route path="/challenge" element={<PathProbe />} />
        </Routes>
      </SessionProvider>
    </MemoryRouter>,
  )

  return fetchMock
}

describe('ResultPage', () => {
  it('shows only the verdict when the details are hidden', async () => {
    renderResult({ session: passwordSession, state: { result: null, attemptsLeft: 2 } })

    expect(await screen.findByText("Your rhythm didn't match this time")).toBeInTheDocument()
    expect(screen.getByText('Not verified')).toBeInTheDocument()
    expect(
      screen.getByText(
        'The score and the key pairs of this check are in your profile after you sign in.',
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByText("2 attempts left. After that, you'll go back to sign in."),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Try a new sentence' })).toHaveAttribute(
      'href',
      '/challenge',
    )
    expect(screen.queryByText(/threshold/)).toBeNull()
  })

  it('shows a verified result from router state', async () => {
    renderResult({ session: verifiedSession, state: { result: accepted, attemptsLeft: 3 } })

    expect(await screen.findByText('Welcome back, ana')).toBeInTheDocument()
    expect(screen.getByText('Verified')).toBeInTheDocument()
    expect(screen.getByText('31 of 38 key pairs were within your usual range.')).toBeInTheDocument()
    expect(screen.getByText('0.82')).toBeInTheDocument()
    expect(screen.getByText('0.11 above threshold')).toBeInTheDocument()
    expect(screen.getByText('threshold 0.71')).toBeInTheDocument()
    expect(screen.getByText('Your pace was close to usual.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Continue to your profile' })).toHaveAttribute(
      'href',
      '/profile',
    )
    expect(screen.getByRole('button', { name: 'Account menu for ana' })).toBeInTheDocument()

    const differences = screen.getByRole('list', { name: 'Biggest differences from your profile' })
    const labels = within(differences)
      .getAllByRole('listitem')
      .map((item) => item.querySelector('[data-pair]')?.textContent)
    expect(labels).toEqual(['i→n', 'a→t', 't→h'])
  })

  it('rejected result makes try again the primary action', async () => {
    renderResult({ session: passwordSession, state: { result: rejected, attemptsLeft: 2 } })

    expect(await screen.findByText("Your rhythm didn't match this time")).toBeInTheDocument()
    expect(screen.getByText('Not verified')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Only 14 of 36 key pairs were within your usual range. A new keyboard, a cold hand or rushing can do this.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('0.28 below threshold')).toBeInTheDocument()
    expect(
      screen.getByText('You paused about 35% longer between keys than you usually do.'),
    ).toBeInTheDocument()
    expect(
      screen.getByText("2 attempts left. After that, you'll go back to sign in."),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Try a new sentence' })).toHaveAttribute(
      'href',
      '/challenge',
    )
    expect(screen.queryByRole('link', { name: 'Continue to your profile' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
  })

  it('omits the pace sentence when pace ratio is null', async () => {
    renderResult({
      session: verifiedSession,
      state: { result: { ...accepted, pace_ratio: null }, attemptsLeft: 3 },
    })

    await screen.findByText('Welcome back, ana')
    expect(screen.queryByText('Your pace was close to usual.')).toBeNull()
  })

  it('fetches the attempt when verified and there is no state', async () => {
    const fetchMock = renderResult({ session: verifiedSession, attempt: jsonResponse(accepted) })

    expect(await screen.findByText('Welcome back, ana')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('/api/attempts/7', expect.anything())
  })

  it('goes to the challenge when not verified and there is no state', async () => {
    const fetchMock = renderResult({ session: passwordSession })

    expect(await screen.findByText('Now at /challenge')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalledWith('/api/attempts/7', expect.anything())
  })

  it('goes to the challenge when the attempt cannot be loaded', async () => {
    renderResult({ session: verifiedSession, attempt: jsonResponse({ detail: 'Not found' }, 404) })

    expect(await screen.findByText('Now at /challenge')).toBeInTheDocument()
  })

  it('labels a passing attempt as someone else', async () => {
    renderResult({
      session: verifiedSession,
      state: { result: { ...accepted, label: 'someone_else' }, attemptsLeft: 0 },
    })

    expect(await screen.findByText('Someone else passed as ana')).toBeInTheDocument()
    expect(screen.getByText('Accepted')).toBeInTheDocument()
    expect(
      screen.getByText("31 of 38 key pairs were within ana's usual range, so this attempt got in."),
    ).toBeInTheDocument()
    expect(screen.getByText('0.11 above threshold')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Let someone else try again' })).toHaveAttribute(
      'href',
      '/someone-else',
    )
    expect(screen.getByRole('link', { name: 'Back to your profile' })).toHaveAttribute(
      'href',
      '/profile',
    )
  })

  it('labels a rejected attempt as someone else without attempts left', async () => {
    renderResult({
      session: verifiedSession,
      state: { result: { ...rejected, label: 'someone_else' }, attemptsLeft: 0 },
    })

    expect(await screen.findByText("Someone else didn't pass as ana")).toBeInTheDocument()
    expect(screen.getByText('Rejected')).toBeInTheDocument()
    expect(
      screen.getByText("Only 14 of 36 key pairs were within ana's usual range."),
    ).toBeInTheDocument()
    expect(screen.queryByText(/attempts left/)).toBeNull()
    expect(
      screen.getByText('They paused about 35% longer between keys than you usually do.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Someone else, this check')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Try a new sentence' })).toBeNull()
  })
})
