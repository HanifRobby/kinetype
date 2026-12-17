import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import type { AttemptReplay, LabParameters, LabReplay } from '../../shared/api/types'
import { SessionProvider } from '../../shared/session/SessionProvider'
import { jsonResponse } from '../../test/stubApi'
import { LabPage } from './LabPage'

const defaults: LabParameters = {
  min_shared_pairs: 10,
  distance_clip: 3,
  mad_epsilon_ms: 5,
  threshold_margin: 0.05,
  fallback_threshold: 0.6,
  outlier_gap_ms: 1500,
  features: ['down_down', 'hold', 'up_down'],
}

const bounds = {
  min_shared_pairs: { min: 1, max: 80, step: 1, whole: true },
  distance_clip: { min: 0.5, max: 10, step: 0.5, whole: false },
  mad_epsilon_ms: { min: 0.5, max: 50, step: 0.5, whole: false },
  threshold_margin: { min: 0, max: 0.5, step: 0.01, whole: false },
  fallback_threshold: { min: 0, max: 1, step: 0.01, whole: false },
  outlier_gap_ms: { min: 200, max: 5000, step: 50, whole: false },
}

function attempt(id: number, score: number, newScore: number | null): AttemptReplay {
  const newAccepted = newScore === null ? null : newScore >= 0.6
  return {
    id,
    created_at: '2026-12-10T09:30:00Z',
    original_score: score,
    original_accepted: score >= 0.67,
    new_score: newScore,
    new_accepted: newAccepted,
    changed: newAccepted !== score >= 0.67,
  }
}

const replay: LabReplay = {
  threshold: {
    value: 0.6,
    default_value: 0.67,
    method: 'leave_one_out',
    leave_one_out_scores: [0.72, 0.65, 0.8, 0.77, 0.9],
    margin: 0.05,
  },
  attempts: [attempt(3, 0.82, 0.85), attempt(2, 0.63, 0.64), attempt(1, 0.3, null)],
  older_attempts: 0,
  missing_samples: 0,
}

function renderLab(replayed: LabReplay = replay) {
  const fetchMock = vi.fn(async (path: string, _init?: RequestInit) => {
    if (path === '/api/session') {
      return jsonResponse({ stage: 'verified', username: 'ana', enrolled: true })
    }

    if (path === '/api/lab/defaults') {
      return jsonResponse({ parameters: defaults, bounds })
    }

    return jsonResponse(replayed)
  })
  vi.stubGlobal('fetch', fetchMock)

  render(
    <MemoryRouter initialEntries={['/lab']}>
      <SessionProvider>
        <Routes>
          <Route path="/lab" element={<LabPage />} />
        </Routes>
      </SessionProvider>
    </MemoryRouter>,
  )

  return fetchMock
}

function replayBodies(fetchMock: ReturnType<typeof renderLab>) {
  return fetchMock.mock.calls
    .filter(([path]) => path === '/api/lab/replay')
    .map(([, init]) => JSON.parse(String(init?.body)) as LabParameters)
}

describe('LabPage', () => {
  it('replays with the defaults and explains the threshold', async () => {
    const fetchMock = renderLab()

    expect(await screen.findByText('2 of 3 decisions change')).toBeInTheDocument()
    expect(replayBodies(fetchMock)).toEqual([defaults])
    expect(screen.getByText('Default 1500 ms')).toBeInTheDocument()
    expect(screen.getByText(/minus the margin/)).toHaveTextContent(
      'The lowest, 0.65, minus the margin 0.05 gives 0.60.',
    )

    const table = screen.getByRole('table', { name: 'Changed decisions' })
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('0.63Not verified0.64Verified')
    expect(rows[1]).toHaveTextContent('No score')
  })

  it('replays again with an edited value and resets to the defaults', async () => {
    const user = userEvent.setup()
    const fetchMock = renderLab()
    const field = await screen.findByRole('spinbutton', { name: 'Pause limit' })

    await user.clear(field)
    await user.type(field, '900')

    await waitFor(() =>
      expect(replayBodies(fetchMock).at(-1)).toEqual({ ...defaults, outlier_gap_ms: 900 }),
    )

    await user.click(screen.getByRole('button', { name: 'Reset to defaults' }))

    await waitFor(() => expect(replayBodies(fetchMock).at(-1)).toEqual(defaults))
    expect(field).toHaveValue(1500)
  })

  it('sends a decimal pause limit', async () => {
    const user = userEvent.setup()
    const fetchMock = renderLab()
    const field = await screen.findByRole('spinbutton', { name: 'Pause limit' })

    await user.clear(field)
    await user.type(field, '900.5')

    await waitFor(() =>
      expect(replayBodies(fetchMock).at(-1)).toEqual({ ...defaults, outlier_gap_ms: 900.5 }),
    )
  })

  it('flags a value out of range and does not send it', async () => {
    const user = userEvent.setup()
    const fetchMock = renderLab()
    const field = await screen.findByRole('spinbutton', { name: 'Distance cap' })
    await screen.findByText('2 of 3 decisions change')

    await user.clear(field)
    await user.type(field, '99')

    expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('Use a value from 0.5 to 10.')).toBeInTheDocument()
    expect(replayBodies(fetchMock).every((body) => body.distance_clip <= 10)).toBe(true)
  })

  it('keeps at least one timing feature on', async () => {
    const user = userEvent.setup()
    renderLab()
    const hold = await screen.findByRole('checkbox', { name: /Hold/ })

    await user.click(screen.getByRole('checkbox', { name: /Down to down/ }))
    await user.click(screen.getByRole('checkbox', { name: /Up to down/ }))

    expect(hold).toBeChecked()
    expect(hold).toBeDisabled()
  })

  it('disables reset again when the features return to the defaults', async () => {
    const user = userEvent.setup()
    renderLab()
    const hold = await screen.findByRole('checkbox', { name: /Hold/ })

    await user.click(hold)
    await user.click(hold)

    expect(screen.getByRole('button', { name: 'Reset to defaults' })).toBeDisabled()
  })

  it('flags a fraction where a whole number is needed', async () => {
    const user = userEvent.setup()
    renderLab()
    const field = await screen.findByRole('spinbutton', { name: 'Shared key pairs needed' })

    await user.clear(field)
    await user.type(field, '10.5')

    expect(field).toHaveAttribute('aria-invalid', 'true')
  })

  it('notes checks made with a previous profile', async () => {
    renderLab({ ...replay, older_attempts: 4 })

    expect(
      await screen.findByText('4 older checks were made with a previous profile and are left out.'),
    ).toBeInTheDocument()
  })

  it('notes checks whose keystrokes are missing', async () => {
    renderLab({ ...replay, missing_samples: 2 })

    expect(
      await screen.findByText('2 checks have no stored keystrokes and are left out.'),
    ).toBeInTheDocument()
  })

  it('shows an empty state with too few checks', async () => {
    renderLab({ ...replay, attempts: [attempt(1, 0.8, 0.8)] })

    expect(await screen.findByText('Too few checks to replay')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Run a practice check' })).toHaveAttribute(
      'href',
      '/challenge',
    )
  })
})
