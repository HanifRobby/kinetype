import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import type { LabParameters, LabReplay } from '../../shared/api/types'
import { SessionProvider } from '../../shared/session/SessionProvider'
import {
  labBounds as bounds,
  labDefaults as defaults,
  labReplay as replay,
  renderLab,
  replayBodies,
  replayedAttempt as attempt,
} from '../../test/labFixtures'
import { jsonResponse } from '../../test/stubApi'
import { LabPage } from './LabPage'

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

  it('waits and replays again while another replay runs', async () => {
    const fetchMock = renderLab()
    const answer = fetchMock.getMockImplementation()!
    let busy = true
    fetchMock.mockImplementation(async (path, init) => {
      if (path === '/api/lab/replay' && busy) {
        busy = false
        return jsonResponse({ detail: 'Another replay is running. Try again soon.' }, 429)
      }

      return answer(path, init)
    })

    await waitFor(() => expect(replayBodies(fetchMock)).toHaveLength(1))
    expect(screen.queryByText('Your checks could not be replayed.')).not.toBeInTheDocument()

    expect(
      await screen.findByText('2 of 3 decisions change', {}, { timeout: 3000 }),
    ).toBeInTheDocument()
    expect(replayBodies(fetchMock)).toHaveLength(2)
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

  it('notes checks past the history limit', async () => {
    renderLab({ ...replay, beyond_limit: 3 })

    expect(
      await screen.findByText(
        '3 of your oldest checks are past the history limit and are left out.',
      ),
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

  it('compares your checks with someone else checks at the lab threshold', async () => {
    renderLab({
      ...replay,
      attempts: [
        ...replay.attempts,
        attempt(4, 0.5, 0.62, 'someone_else'),
        attempt(5, 0.4, 0.41, 'someone_else'),
        attempt(6, 0.3, null, 'someone_else'),
      ],
    })

    const card = await screen.findByRole('region', { name: 'You and someone else' })

    expect(screen.getByText('2 of 3 decisions change')).toBeInTheDocument()
    expect(within(card).getByText('Your checks that pass').nextElementSibling).toHaveTextContent(
      '2 of 3 (67%)',
    )
    expect(
      within(card).getByText("Someone else's checks that pass").nextElementSibling,
    ).toHaveTextContent('1 of 3 (33%)')
    expect(within(card).getByText(/anecdotes, not a measured error rate/)).toBeInTheDocument()
    expect(
      within(card).getByText(
        '2 checks get no score with these settings, so they count as not passing.',
      ),
    ).toBeInTheDocument()
    expect(
      within(card).getByRole('img', {
        name: 'Lab scores against the threshold 0.60. Your checks: 0.85, 0.64, no score. Someone else: 0.62, 0.41, no score.',
      }),
    ).toBeInTheDocument()
  })

  it('leaves out the comparison without someone else checks', async () => {
    renderLab()

    await screen.findByText('2 of 3 decisions change')

    expect(screen.queryByRole('region', { name: 'You and someone else' })).toBeNull()
  })

  it('counts only your checks toward the minimum', async () => {
    renderLab({
      ...replay,
      attempts: [
        attempt(1, 0.8, 0.8),
        attempt(2, 0.4, 0.4, 'someone_else'),
        attempt(3, 0.4, 0.4, 'someone_else'),
      ],
    })

    expect(await screen.findByText('Too few checks to replay')).toBeInTheDocument()
  })

  it('shows the comparison with one check from each typist below the owner minimum', async () => {
    renderLab({
      ...replay,
      attempts: [attempt(1, 0.8, 0.8), attempt(2, 0.4, 0.4, 'someone_else')],
    })

    expect(await screen.findByText('Too few checks to replay')).toBeInTheDocument()
    expect(await screen.findByRole('region', { name: 'You and someone else' })).toBeInTheDocument()
  })

  it('toggles learning replay and renders the score and threshold drift chart', async () => {
    const user = userEvent.setup()
    const adaptiveReplay: LabReplay = {
      ...replay,
      threshold: {
        ...replay.threshold,
        value: 0.68,
        leave_one_out_scores: [0.73, 0.74, 0.8, 0.77, 0.9, 0.81, 0.75],
      },
      adaptive: {
        initial_threshold: 0.6,
        final_threshold: 0.68,
        learned_count: 2,
        steps: [
          {
            attempt_id: 1,
            created_at: '2026-12-09T09:30:00Z',
            original_score: 0.3,
            new_score: 0.32,
            threshold_before: 0.6,
            threshold_after: 0.6,
            learned: false,
          },
          {
            attempt_id: 2,
            created_at: '2026-12-10T09:30:00Z',
            original_score: 0.63,
            new_score: 0.64,
            threshold_before: 0.6,
            threshold_after: 0.64,
            learned: true,
          },
          {
            attempt_id: 3,
            created_at: '2026-12-11T09:30:00Z',
            original_score: 0.82,
            new_score: 0.85,
            threshold_before: 0.64,
            threshold_after: 0.68,
            learned: true,
          },
        ],
      },
    }
    const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
      if (path === '/api/session') {
        return jsonResponse({ stage: 'verified', username: 'ana', enrolled: true })
      }
      if (path === '/api/lab/defaults') {
        return jsonResponse({ parameters: defaults, bounds })
      }
      const body = JSON.parse(String(init?.body)) as LabParameters
      return jsonResponse(body.learn_from_verified ? adaptiveReplay : replay)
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

    const toggle = await screen.findByRole('checkbox', { name: /Replay as if learning was on/ })
    expect(toggle).not.toBeChecked()

    await user.click(toggle)

    await waitFor(() =>
      expect(replayBodies(fetchMock).at(-1)).toEqual({ ...defaults, learn_from_verified: true }),
    )
    expect(
      await screen.findByRole('heading', { name: 'Score and threshold drift' }),
    ).toBeInTheDocument()
    expect(screen.getByText('2 learned, threshold 0.60 to 0.68')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /Threshold moved from 0.60 to 0.68/ })).toBeInTheDocument()
  })

  it('selects a someone-else check for the poisoning demo and shows threshold and score shifts', async () => {
    const user = userEvent.setup()
    const strangerAttempt = attempt(4, 0.35, 0.36, 'someone_else')
    const baseWithStranger: LabReplay = {
      ...replay,
      attempts: [...replay.attempts, strangerAttempt],
    }
    const poisonedReplay: LabReplay = {
      ...baseWithStranger,
      threshold: {
        ...replay.threshold,
        value: 0.42,
      },
      adaptive: {
        initial_threshold: 0.6,
        final_threshold: 0.42,
        learned_count: 1,
        steps: [
          {
            attempt_id: 4,
            created_at: '2026-12-09T09:30:00Z',
            original_score: 0.35,
            new_score: 0.36,
            threshold_before: 0.6,
            threshold_after: 0.42,
            learned: true,
          },
          {
            attempt_id: 3,
            created_at: '2026-12-13T09:30:00Z',
            original_score: 0.82,
            new_score: 0.77,
            threshold_before: 0.42,
            threshold_after: 0.42,
            learned: false,
          },
        ],
      },
      poison: {
        poison_attempt_id: 4,
        poison_created_at: '2026-12-09T09:30:00Z',
        original_score: 0.35,
        threshold_before: 0.6,
        threshold_after: 0.42,
        threshold_delta: -0.18,
        later_checks: [
          {
            attempt_id: 3,
            created_at: '2026-12-13T09:30:00Z',
            label: 'someone_else',
            clean_score: 0.5,
            clean_accepted: false,
            poisoned_score: 0.56,
            poisoned_accepted: true,
            score_delta: 0.06,
            decision_flipped: true,
          },
        ],
      },
    }

    const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
      if (path === '/api/session') {
        return jsonResponse({ stage: 'verified', username: 'ana', enrolled: true })
      }
      if (path === '/api/lab/defaults') {
        return jsonResponse({ parameters: defaults, bounds })
      }
      const body = JSON.parse(String(init?.body)) as LabParameters
      return jsonResponse(body.poison_attempt_id === 4 ? poisonedReplay : baseWithStranger)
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

    const select = await screen.findByLabelText('Someone-else check to treat as learned')
    await user.selectOptions(select, '4')

    await waitFor(() =>
      expect(replayBodies(fetchMock).at(-1)).toEqual({ ...defaults, poison_attempt_id: 4 }),
    )
    const demo = screen.getByRole('region', { name: 'Profile poisoning demo' })
    expect(within(demo).getByText('-0.18')).toBeInTheDocument()
    const table = within(demo).getByRole('table', { name: 'Later checks after poisoning' })
    expect(table).toHaveTextContent('+0.06')
    expect(table).toHaveTextContent('Flipped')
  })
})
