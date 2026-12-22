import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import type { SessionView } from '../../shared/api/types'
import { SessionProvider } from '../../shared/session/SessionProvider'
import { EnrollmentPage } from './EnrollmentPage'

const passwordSession: SessionView = {
  stage: 'password_ok',
  username: 'ana',
  enrolled: false,
  registration_requires_invite: false,
}
const verifiedSession: SessionView = {
  stage: 'verified',
  username: 'ana',
  enrolled: true,
  registration_requires_invite: false,
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status })
}

function step(text: string | null, completed: number) {
  return { sentence_id: text ? completed + 1 : null, text, completed, required: 5 }
}

function PathProbe() {
  return <p>Now at {useLocation().pathname}</p>
}

type Responses = {
  steps: Response[]
  submits?: Response[]
}

function renderEnrollment({ steps, submits = [] }: Responses) {
  let sessionRequests = 0
  const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    if (path === '/api/session') {
      sessionRequests += 1
      return jsonResponse(sessionRequests === 1 ? passwordSession : verifiedSession)
    }

    if (path === '/api/logout') {
      return new Response(null, { status: 204 })
    }

    if (path === '/api/enroll' && init?.method === 'POST') {
      return submits.shift() ?? jsonResponse({}, 500)
    }

    return steps.shift() ?? jsonResponse({}, 500)
  })
  vi.stubGlobal('fetch', fetchMock)

  render(
    <MemoryRouter initialEntries={['/enroll']}>
      <SessionProvider>
        <Routes>
          <Route path="/enroll" element={<EnrollmentPage />} />
          <Route path="/profile" element={<PathProbe />} />
          <Route path="/" element={<PathProbe />} />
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

async function typingInput() {
  return screen.findByLabelText('Type the sentence shown')
}

describe('EnrollmentPage', () => {
  it('next button is disabled until sentence is complete', async () => {
    renderEnrollment({ steps: [jsonResponse(step('the cat', 1))] })
    const input = await typingInput()

    expect(screen.getByText('Sentence 2 of 5')).toBeInTheDocument()
    await waitFor(() => expect(input).toHaveFocus())

    const next = screen.getByRole('button', { name: 'Next sentence' })
    expect(next).toBeDisabled()

    typeSentence(input, 'the ca')
    expect(next).toBeDisabled()

    typeSentence(input, 'the cat')
    expect(next).toBeEnabled()
  })

  it('posts the sample and loads the next sentence', async () => {
    const fetchMock = renderEnrollment({
      steps: [jsonResponse(step('the cat', 0)), jsonResponse(step('a dog', 1))],
      submits: [jsonResponse({ completed: 1, required: 5, profile_ready: false })],
    })
    const input = await typingInput()

    typeSentence(input, 'the cat')
    fireEvent.click(screen.getByRole('button', { name: 'Next sentence' }))

    expect(await screen.findByText('Sentence 2 of 5')).toBeInTheDocument()
    expect(screen.getByLabelText('Type the sentence shown')).toHaveValue('')
    await waitFor(() => expect(screen.getByLabelText('Type the sentence shown')).toHaveFocus())

    const submitCall = fetchMock.mock.calls.find(([path]) => path === '/api/enroll')
    const body = JSON.parse(String(submitCall?.[1]?.body))
    expect(body.sentence_id).toBe(1)
    expect(body.typed_text).toBe('the cat')
    expect(body.events).toHaveLength(7)
  })

  it('goes to profile after the last sample', async () => {
    const fetchMock = renderEnrollment({
      steps: [jsonResponse(step('the cat', 4))],
      submits: [jsonResponse({ completed: 5, required: 5, profile_ready: true })],
    })
    const input = await typingInput()

    typeSentence(input, 'the cat')
    fireEvent.click(screen.getByRole('button', { name: 'Next sentence' }))

    expect(await screen.findByText('Now at /profile')).toBeInTheDocument()
    const paths = fetchMock.mock.calls.map(([path]) => path)
    expect(paths.filter((path) => path === '/api/session')).toHaveLength(2)
    expect(paths.lastIndexOf('/api/session')).toBeGreaterThan(paths.indexOf('/api/enroll'))
  })

  it('goes to profile when enrollment is already complete', async () => {
    renderEnrollment({ steps: [jsonResponse(step(null, 5))] })

    expect(await screen.findByText('Now at /profile')).toBeInTheDocument()
  })

  it('shows a 422 as an alert and resets the same sentence', async () => {
    renderEnrollment({
      steps: [jsonResponse(step('the cat', 0))],
      submits: [jsonResponse({ detail: 'Too many typos' }, 422)],
    })
    const input = await typingInput()

    typeSentence(input, 'thx cat')
    fireEvent.click(screen.getByRole('button', { name: 'Next sentence' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Too many typos')
    expect(input).toHaveValue('')
    expect(screen.getByText('Sentence 1 of 5')).toBeInTheDocument()
    expect(screen.getByText('the cat')).toBeInTheDocument()
  })

  it('redo clears the typed text', async () => {
    renderEnrollment({ steps: [jsonResponse(step('the cat', 0))] })
    const input = await typingInput()

    typeSentence(input, 'the')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Redo this sentence' }))

    expect(input).toHaveValue('')
  })

  it('save and finish later signs out and goes home', async () => {
    const fetchMock = renderEnrollment({ steps: [jsonResponse(step('the cat', 0))] })
    await typingInput()

    await userEvent.setup().click(screen.getByRole('button', { name: 'Save and finish later' }))

    expect(await screen.findByText('Now at /')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/logout',
      expect.objectContaining({ method: 'POST' }),
    )
  })

  it('offers a retry when the sentence fails to load', async () => {
    renderEnrollment({
      steps: [jsonResponse({ detail: 'boom' }, 500), jsonResponse(step('the cat', 0))],
    })

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Try again' }))

    await waitFor(() =>
      expect(screen.getByLabelText('Type the sentence shown')).toBeInTheDocument(),
    )
  })
})
