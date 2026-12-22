import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import type { AttemptResult, SessionView, SomeoneElseOutcome } from '../../shared/api/types'
import { SessionProvider } from '../../shared/session/SessionProvider'
import { SomeoneElsePage } from './SomeoneElsePage'

const verifiedSession: SessionView = {
  stage: 'verified',
  username: 'ana',
  enrolled: true,
  registration_requires_invite: false,
}

const result: AttemptResult = {
  id: 9,
  created_at: '2026-12-11T10:00:00Z',
  score: 0.42,
  threshold: 0.71,
  accepted: false,
  label: 'someone_else',
  shared_pairs: 38,
  pairs_within_range: 12,
  pace_ratio: 1.3,
  pairs: [],
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status })
}

function sentence(text: string) {
  return { sentence_id: 4, text, max_typos: 5 }
}

function outcome(status: SomeoneElseOutcome['status'], attempt: AttemptResult | null) {
  return { status, result: attempt }
}

function LocationProbe() {
  const location = useLocation()
  return (
    <>
      <p>Now at {location.pathname}</p>
      <p>State {JSON.stringify(location.state)}</p>
    </>
  )
}

function renderPage(sentences: Response[], submits: Response[] = []) {
  const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    if (path === '/api/session') {
      return jsonResponse(verifiedSession)
    }

    if (path === '/api/someone-else' && init?.method === 'POST') {
      return submits.shift() ?? jsonResponse({}, 500)
    }

    return sentences.shift() ?? jsonResponse({}, 500)
  })
  vi.stubGlobal('fetch', fetchMock)

  render(
    <MemoryRouter initialEntries={['/someone-else']}>
      <SessionProvider>
        <Routes>
          <Route path="/someone-else" element={<SomeoneElsePage />} />
          <Route path="/result/:attemptId" element={<LocationProbe />} />
        </Routes>
      </SessionProvider>
    </MemoryRouter>,
  )

  return fetchMock
}

function typeSentence(input: HTMLElement, text: string) {
  for (const [index, character] of [...text].entries()) {
    fireEvent.keyDown(input, { code: 'KeyA', key: character })
    fireEvent.change(input, { target: { value: text.slice(0, index + 1) } })
    fireEvent.keyUp(input, { code: 'KeyA', key: character })
  }
}

function score() {
  fireEvent.click(screen.getByRole('button', { name: 'Score this attempt' }))
}

describe('SomeoneElsePage', () => {
  it('says who types now and keeps the typing rules', async () => {
    renderPage([jsonResponse(sentence('the cat'))])
    const input = await screen.findByLabelText('Type the sentence shown')

    expect(screen.getByRole('heading', { name: 'Let someone else try' })).toBeInTheDocument()
    expect(
      await screen.findByText(
        "Hand the keyboard to someone else. They type the sentence for ana's account.",
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('Typos 0 of 5')).toBeInTheDocument()
    expect(screen.queryByText(/Attempt \d of 3/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Score this attempt' })).toBeDisabled()

    typeSentence(input, 'the cat')
    expect(screen.getByRole('button', { name: 'Score this attempt' })).toBeEnabled()
  })

  it('goes to the result with the someone else attempt', async () => {
    const fetchMock = renderPage(
      [jsonResponse(sentence('the cat'))],
      [jsonResponse(outcome('rejected', result))],
    )
    typeSentence(await screen.findByLabelText('Type the sentence shown'), 'the cat')
    score()

    expect(await screen.findByText('Now at /result/9')).toBeInTheDocument()
    expect(screen.getByText(/"label":"someone_else"/)).toBeInTheDocument()
    const paths = fetchMock.mock.calls.map(([path]) => path)
    expect(paths.filter((path) => path === '/api/session')).toHaveLength(1)
  })

  it('too many typos asks to type the same sentence again', async () => {
    renderPage([jsonResponse(sentence('the cat'))], [jsonResponse(outcome('too_many_typos', null))])
    const input = await screen.findByLabelText('Type the sentence shown')
    typeSentence(input, 'the cat')
    score()

    expect(await screen.findByText(/Too many typos to compare the rhythm/)).toBeInTheDocument()
    expect(input).toHaveValue('')
  })

  it('not enough data loads a new sentence', async () => {
    renderPage(
      [jsonResponse(sentence('the cat')), jsonResponse(sentence('a dog'))],
      [jsonResponse(outcome('not_enough_data', null))],
    )
    typeSentence(await screen.findByLabelText('Type the sentence shown'), 'the cat')
    score()

    expect(
      await screen.findByText('Type a little more naturally and try again'),
    ).toBeInTheDocument()
    expect(await screen.findByText('a dog')).toBeInTheDocument()
  })
})
