import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import type { Inspection } from '../../shared/api/types'
import { SessionProvider } from '../../shared/session/SessionProvider'
import { InspectPage } from './InspectPage'

const inspection: Inspection = {
  source: 'attempt',
  id: 9,
  label: 'someone_else',
  created_at: '2026-12-17T10:00:00Z',
  sentence: 'the',
  typed_text: 'the',
  events: [
    { code: 'KeyT', key: 't', down: 0, up: 120, hold_ms: 120, verifier_skips: false },
    { code: 'KeyH', key: 'h', down: 100, up: 180, hold_ms: 80, verifier_skips: false },
    {
      code: 'Backspace',
      key: 'Backspace',
      down: 300,
      up: 360,
      hold_ms: 60,
      verifier_skips: true,
    },
  ],
  overlaps: [{ first_index: 0, second_index: 1, overlap_ms: 20 }],
  down_down_histogram: [
    { start_ms: 100, count: 1 },
    { start_ms: 200, count: 1 },
  ],
  up_down_histogram: [
    { start_ms: -20, count: 1 },
    { start_ms: 120, count: 1 },
  ],
  quantization: { step_ms: 8, concentration: 0.95, interval_count: 180 },
  timestamp_resolution_ms: 0.1,
  gap_limit_ms: 1500,
  anomalies: [{ kind: 'backspace', event_indices: [2], verifier_skips: true }],
  pairs: [
    { first_index: 0, pair_code: 'KeyT>KeyH', label: 't→h', down_down_ms: 100, status: 'used' },
    {
      first_index: 1,
      pair_code: 'KeyH>Backspace',
      label: 'h→backspace',
      down_down_ms: 200,
      status: 'excluded_key',
    },
  ],
}

function renderAt(path: string, status = 200) {
  const fetchMock = vi.fn(async (requestPath: string) =>
    requestPath === '/api/session'
      ? new Response(JSON.stringify({ stage: 'verified', username: 'ana', enrolled: true }))
      : new Response(
          JSON.stringify(
            path.includes('/sample/')
              ? { ...inspection, source: 'sample', label: null }
              : inspection,
          ),
          { status },
        ),
  )
  vi.stubGlobal('fetch', fetchMock)

  render(
    <MemoryRouter initialEntries={[path]}>
      <SessionProvider>
        <Routes>
          <Route path="/inspect/:source/:id" element={<InspectPage />} />
          <Route path="/profile" element={<h1>Profile</h1>} />
        </Routes>
      </SessionProvider>
    </MemoryRouter>,
  )

  return fetchMock
}

describe('InspectPage', () => {
  it('loads the attempt and shows the facts and notes', async () => {
    const fetchMock = renderAt('/inspect/attempt/9')

    const facts = await screen.findByRole('region', { name: 'Facts' })

    expect(fetchMock).toHaveBeenCalledWith('/api/inspect/attempts/9', expect.anything())
    expect(screen.getByText('Someone else typed this')).toBeInTheDocument()
    expect(within(facts).getByText('about 8 ms (125 Hz)')).toBeInTheDocument()
    expect(within(facts).getByText('0.95 over 180 intervals')).toBeInTheDocument()
    expect(within(facts).getByText('0.1 ms')).toBeInTheDocument()
    expect(within(facts).getByText('1 of 2')).toBeInTheDocument()
    expect(
      within(facts).getByText(
        'Your key times come in steps of about 8 ms (125 Hz), from the keyboard polling, the browser frame timer or the system timer; this is an estimate from 180 intervals, with a concentration of 0.95 out of 1.',
      ),
    ).toBeInTheDocument()
  })

  it('loads an enrollment sample from its own endpoint', async () => {
    const fetchMock = renderAt('/inspect/sample/31')

    await screen.findByRole('region', { name: 'Facts' })

    expect(fetchMock).toHaveBeenCalledWith('/api/inspect/samples/31', expect.anything())
  })

  it('reads out the exact times of a focused bar', async () => {
    renderAt('/inspect/attempt/9')

    const timeline = await screen.findByRole('group', { name: 'Key press timeline' })
    const firstBar = within(timeline).getByRole('img', { name: /^Key 1:/ })

    expect(firstBar).toHaveAttribute('tabindex', '0')

    fireEvent.focus(firstBar)

    expect(
      screen.getByText(
        'Key 1: t (KeyT), down 0.0 ms, up 120.0 ms, held 120.0 ms, next key went down 20.0 ms before this one went up',
        { selector: 'p' },
      ),
    ).toBeInTheDocument()
  })

  it('names a skipped key in its bar label', async () => {
    renderAt('/inspect/attempt/9')

    const timeline = await screen.findByRole('group', { name: 'Key press timeline' })

    expect(
      within(timeline).getByRole('img', {
        name: /^Key 3: Backspace .*the verifier uses no pair with this key$/,
      }),
    ).toBeInTheDocument()
  })

  it('describes the arrow keys of the histograms', async () => {
    renderAt('/inspect/attempt/9')

    const histogram = await screen.findByRole('group', { name: /^Press to press/ })

    expect(histogram).toHaveAccessibleDescription(
      'Use the left and right arrow keys to read each bar.',
    )
  })

  it('says nothing about a step when there are too few intervals', async () => {
    vi.stubGlobal('fetch', async (requestPath: string) =>
      requestPath === '/api/session'
        ? new Response(JSON.stringify({ stage: 'verified', username: 'ana', enrolled: true }))
        : new Response(JSON.stringify({ ...inspection, quantization: null })),
    )
    render(
      <MemoryRouter initialEntries={['/inspect/attempt/9']}>
        <SessionProvider>
          <Routes>
            <Route path="/inspect/:source/:id" element={<InspectPage />} />
          </Routes>
        </SessionProvider>
      </MemoryRouter>,
    )

    await screen.findByRole('region', { name: 'Facts' })

    expect(screen.queryByText('Quantization step')).not.toBeInTheDocument()
    expect(screen.queryByText(/step/i)).not.toBeInTheDocument()
  })

  it('lists the pairs the verifier did not use and why', async () => {
    renderAt('/inspect/attempt/9')

    const table = await screen.findByRole('table', { name: 'Key pairs the verifier did not use' })

    expect(within(table).getByText('h→backspace')).toBeInTheDocument()
    expect(within(table).getByText('Skipped: Backspace or modifier key')).toBeInTheDocument()
  })

  it('shows an error with retry when the keystrokes cannot load', async () => {
    renderAt('/inspect/attempt/9', 404)

    expect(await screen.findByRole('alert')).toHaveTextContent('These keystrokes could not load.')
  })

  it('sends an unknown source back to the profile', async () => {
    renderAt('/inspect/other/1')

    expect(await screen.findByRole('heading', { name: 'Profile' })).toBeInTheDocument()
  })
})
