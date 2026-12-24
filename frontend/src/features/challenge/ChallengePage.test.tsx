import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import type { AttemptResult, ChallengeOutcome, SessionView } from '../../shared/api/types'
import { SessionProvider } from '../../shared/session/SessionProvider'
import { anonymousSession } from '../../shared/session/useSession'
import {
  LocationProbe,
  passwordSession,
  typeSentence,
  typingInput,
  verifiedSession,
} from '../../test/pageHelpers'
import { jsonResponse } from '../../test/stubApi'
import { RequireStage } from '../../app/RequireStage'
import { ChallengePage } from './ChallengePage'

const result: AttemptResult = {
  id: 7,
  created_at: '2026-12-11T10:00:00Z',
  score: 0.82,
  threshold: 0.71,
  accepted: true,
  label: 'owner',
  shared_pairs: 38,
  pairs_within_range: 31,
  pace_ratio: 1.02,
  pairs: [],
}

function sentence(text: string, attemptsLeft = 3, waitSeconds = 0) {
  return {
    sentence_id: 1,
    text,
    max_typos: 5,
    attempts_left: attemptsLeft,
    wait_seconds: waitSeconds,
  }
}

function outcome(
  status: ChallengeOutcome['status'],
  attemptsLeft: number,
  attempt: AttemptResult | null,
  waitSeconds = 0,
  attemptId = attempt?.id ?? null,
) {
  return {
    status,
    attempts_left: attemptsLeft,
    wait_seconds: waitSeconds,
    attempt_id: attemptId,
    result: attempt,
  }
}

type Responses = {
  sentences: Response[]
  submits?: Response[]
  sessionAfterSubmit?: SessionView
  initialSession?: SessionView
}

function renderChallenge({
  sentences,
  submits = [],
  sessionAfterSubmit = passwordSession,
  initialSession = passwordSession,
}: Responses) {
  let sessionRequests = 0
  const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    if (path === '/api/session') {
      sessionRequests += 1
      return jsonResponse(sessionRequests === 1 ? initialSession : sessionAfterSubmit)
    }

    if (path === '/api/challenge' && init?.method === 'POST') {
      return submits.shift() ?? jsonResponse({}, 500)
    }

    return sentences.shift() ?? jsonResponse({}, 500)
  })
  vi.stubGlobal('fetch', fetchMock)

  render(
    <MemoryRouter initialEntries={['/challenge']}>
      <SessionProvider>
        <Routes>
          <Route element={<RequireStage stage="password_ok" />}>
            <Route path="/challenge" element={<ChallengePage />} />
          </Route>
          <Route path="/result/:attemptId" element={<LocationProbe />} />
          <Route path="/sign-in" element={<LocationProbe />} />
        </Routes>
      </SessionProvider>
    </MemoryRouter>,
  )

  return fetchMock
}

function verify() {
  fireEvent.click(screen.getByRole('button', { name: 'Verify' }))
}

describe('ChallengePage', () => {
  it('shows the wait and keeps verify off while checks are paused', async () => {
    renderChallenge({ sentences: [jsonResponse(sentence('the cat', 0, 290))] })
    const input = await typingInput()

    typeSentence(input, 'the cat')

    expect(
      screen.getByText('Checks are paused for this account. Try again in 5 minutes.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Verify' })).toBeDisabled()
    expect(screen.queryByText('Attempt 3 of 3')).toBeNull()
  })

  it('loads a new sentence when the wait is over', async () => {
    renderChallenge({
      sentences: [jsonResponse(sentence('the cat', 0, 1)), jsonResponse(sentence('a dog'))],
    })
    expect(await screen.findByText(/Checks are paused/)).toBeInTheDocument()

    await waitFor(() => expect(screen.queryByText(/Checks are paused/)).toBeNull(), {
      timeout: 3000,
    })
    typeSentence(await typingInput(), 'a dog')

    expect(screen.getByRole('button', { name: 'Verify' })).toBeEnabled()
  })

  it('reloads the sentence to show the wait when checks became paused', async () => {
    renderChallenge({
      sentences: [jsonResponse(sentence('the cat')), jsonResponse(sentence('a dog', 0, 60))],
      submits: [
        jsonResponse({ detail: 'Checks are paused for this account. Try again later.' }, 429),
      ],
    })
    const input = await typingInput()

    typeSentence(input, 'the cat')
    verify()

    expect(
      await screen.findByText('Checks are paused for this account. Try again in 1 minute.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Verify' })).toBeDisabled()
  })

  it('says that the sentence expired and shows a new one', async () => {
    const expired = 'The sentence expired. Type this new one.'
    renderChallenge({
      sentences: [jsonResponse(sentence('the cat')), jsonResponse(sentence('a dog'))],
      submits: [jsonResponse({ detail: expired }, 410)],
    })
    typeSentence(await typingInput(), 'the cat')

    verify()

    expect(await screen.findByRole('alert')).toHaveTextContent(expired)
    typeSentence(await typingInput(), 'a dog')
    expect(screen.getByRole('button', { name: 'Verify' })).toBeEnabled()
  })

  it('loads a new sentence when the sentence was not issued', async () => {
    renderChallenge({
      sentences: [jsonResponse(sentence('the cat')), jsonResponse(sentence('a dog'))],
      submits: [jsonResponse({ detail: 'Sentence was not issued' }, 400)],
    })
    typeSentence(await typingInput(), 'the cat')

    verify()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This sentence is no longer valid. Type this new one.',
    )
    typeSentence(await typingInput(), 'a dog')
    expect(screen.getByRole('button', { name: 'Verify' })).toBeEnabled()
  })

  it('keeps the sentence after another refused request', async () => {
    const fetchMock = renderChallenge({
      sentences: [jsonResponse(sentence('the cat'))],
      submits: [jsonResponse({ detail: 'There was an error parsing the body' }, 400)],
    })
    typeSentence(await typingInput(), 'the cat')

    verify()

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong. Try again.')
    expect(
      fetchMock.mock.calls.filter(([, init]) => !init?.method || init.method === 'GET'),
    ).toHaveLength(2)
  })

  it('rejected without details goes to the result with the attempt id', async () => {
    renderChallenge({
      sentences: [jsonResponse(sentence('the cat'))],
      submits: [jsonResponse(outcome('rejected', 2, null, 0, 9))],
    })
    const input = await typingInput()

    typeSentence(input, 'the cat')
    verify()

    expect(await screen.findByText('Now at /result/9')).toBeInTheDocument()
    expect(screen.getByText('State {"result":null,"attemptsLeft":2}')).toBeInTheDocument()
  })

  it('shows the sentence, attempt pips and a live typo counter', async () => {
    renderChallenge({ sentences: [jsonResponse(sentence('the cat', 2))] })
    const input = await typingInput()

    expect(screen.getByRole('heading', { name: "Confirm it's you" })).toBeInTheDocument()
    expect(screen.getByText('Attempt 2 of 3')).toBeInTheDocument()
    expect(screen.getByText('Typos 0 of 5')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Verify' })).toBeDisabled()
    expect(document.querySelector('[data-bar]')).toBeNull()

    typeSentence(input, 'thx')
    expect(screen.getByText('Typos 1 of 5')).toBeInTheDocument()

    typeSentence(input, 'the cat')
    expect(screen.getByRole('button', { name: 'Verify' })).toBeEnabled()
  })

  it('shows the pending header and step eyebrow after the password', async () => {
    renderChallenge({ sentences: [jsonResponse(sentence('the cat'))] })
    await typingInput()

    expect(await screen.findByText('Signing in as ana')).toBeInTheDocument()
    expect(screen.getByText('Password accepted. Step 2 of 2')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Account menu for ana' })).toBeNull()
  })

  it('uses the app header without the step eyebrow for a practice check', async () => {
    renderChallenge({
      sentences: [jsonResponse(sentence('the cat'))],
      initialSession: verifiedSession,
    })
    await typingInput()

    expect(await screen.findByRole('button', { name: 'Account menu for ana' })).toBeInTheDocument()
    expect(screen.queryByText('Password accepted. Step 2 of 2')).toBeNull()
    expect(screen.queryByText('Signing in as ana')).toBeNull()
  })

  it('verified refreshes the session and goes to the result', async () => {
    const fetchMock = renderChallenge({
      sentences: [jsonResponse(sentence('the cat'))],
      submits: [jsonResponse(outcome('verified', 3, result))],
      sessionAfterSubmit: verifiedSession,
    })
    const input = await typingInput()

    typeSentence(input, 'the cat')
    verify()

    expect(await screen.findByText('Now at /result/7')).toBeInTheDocument()
    expect(screen.getByText(/"accepted":true/)).toBeInTheDocument()
    const paths = fetchMock.mock.calls.map(([path]) => path)
    expect(paths.lastIndexOf('/api/session')).toBeGreaterThan(paths.indexOf('/api/challenge'))

    const submitCall = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')
    const body = JSON.parse(String(submitCall?.[1]?.body))
    expect(body).toMatchObject({ sentence_id: 1, typed_text: 'the cat' })
    expect(body.events).toHaveLength(7)
  })

  it('rejected goes to the result with attempts left', async () => {
    renderChallenge({
      sentences: [jsonResponse(sentence('the cat'))],
      submits: [jsonResponse(outcome('rejected', 2, { ...result, accepted: false }))],
    })
    const input = await typingInput()

    typeSentence(input, 'the cat')
    verify()

    expect(await screen.findByText('Now at /result/7')).toBeInTheDocument()
    expect(screen.getByText(/"attemptsLeft":2/)).toBeInTheDocument()
  })

  it('locked out sends user to sign in with message', async () => {
    const fetchMock = renderChallenge({
      sentences: [jsonResponse(sentence('the cat', 1))],
      submits: [jsonResponse(outcome('locked_out', 0, { ...result, accepted: false }, 60))],
      sessionAfterSubmit: anonymousSession,
    })
    const input = await typingInput()

    typeSentence(input, 'the cat')
    verify()

    expect(await screen.findByText('Now at /sign-in')).toBeInTheDocument()
    expect(
      screen.getByText('State {"message":"Too many attempts. Sign in again in 1 minute."}'),
    ).toBeInTheDocument()
    const paths = fetchMock.mock.calls.map(([path]) => path)
    expect(paths.filter((path) => path === '/api/session')).toHaveLength(1)
  })

  it('too many typos shows an alert and keeps the same sentence', async () => {
    const fetchMock = renderChallenge({
      sentences: [jsonResponse(sentence('the cat'))],
      submits: [jsonResponse(outcome('too_many_typos', 3, null))],
    })
    const input = await typingInput()

    typeSentence(input, 'thx dog')
    verify()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many typos to compare your rhythm. Start this sentence again. This does not count as an attempt.',
    )
    expect(input).toHaveValue('')
    expect(screen.getByText('the cat')).toBeInTheDocument()
    expect(screen.getByText('Attempt 1 of 3')).toBeInTheDocument()
    expect(
      fetchMock.mock.calls.filter(
        ([path, init]) => path === '/api/challenge' && init?.method === 'GET',
      ),
    ).toHaveLength(1)
  })

  it('not enough data asks for natural typing and loads a new sentence', async () => {
    renderChallenge({
      sentences: [jsonResponse(sentence('the cat')), jsonResponse(sentence('a dog'))],
      submits: [jsonResponse(outcome('not_enough_data', 3, null))],
    })
    const input = await typingInput()

    typeSentence(input, 'the cat')
    verify()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Type a little more naturally and try again. This counts as an attempt.',
    )
    expect(await screen.findByText('a dog')).toBeInTheDocument()
    expect(input).toHaveValue('')
  })

  it('says when to try again after too many checks in a day', async () => {
    const detail = 'This account saved 500 checks in 24 hours. Try again in 3 h 30 min.'
    renderChallenge({ sentences: [jsonResponse({ detail }, 429)], submits: [] })

    expect(await screen.findByRole('alert')).toHaveTextContent(detail)
  })

  it('shows the load error when the new sentence fails to load', async () => {
    renderChallenge({
      sentences: [jsonResponse(sentence('the cat')), jsonResponse({ detail: 'boom' }, 500)],
      submits: [jsonResponse(outcome('not_enough_data', 3, null))],
    })
    const input = await typingInput()

    typeSentence(input, 'the cat')
    verify()

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the sentence.')
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('retry after a failed load starts with an empty input', async () => {
    renderChallenge({
      sentences: [
        jsonResponse(sentence('the cat')),
        jsonResponse({ detail: 'boom' }, 500),
        jsonResponse(sentence('a dog')),
      ],
      submits: [jsonResponse(outcome('not_enough_data', 3, null))],
    })
    const input = await typingInput()

    typeSentence(input, 'the cat')
    verify()

    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))

    expect(await screen.findByText('a dog')).toBeInTheDocument()
    expect(screen.getByLabelText('Type the sentence shown')).toHaveValue('')
    expect(screen.getByText('Typos 0 of 5')).toBeInTheDocument()
  })

  it('shows the generic error for an unexpected outcome', async () => {
    renderChallenge({
      sentences: [jsonResponse(sentence('the cat'))],
      submits: [jsonResponse(outcome('verified', 3, null))],
    })
    const input = await typingInput()

    typeSentence(input, 'the cat')
    verify()

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong. Try again.')
  })

  it('shows a 422 detail as an alert and resets the input', async () => {
    renderChallenge({
      sentences: [jsonResponse(sentence('the cat'))],
      submits: [jsonResponse({ detail: 'Key events are out of order' }, 422)],
    })
    const input = await typingInput()

    typeSentence(input, 'the cat')
    verify()

    expect(await screen.findByRole('alert')).toHaveTextContent('Key events are out of order')
    expect(input).toHaveValue('')
    expect(screen.getByText('the cat')).toBeInTheDocument()
  })
})
