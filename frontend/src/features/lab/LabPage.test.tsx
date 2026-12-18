import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import {
  labDefaults as defaults,
  labReplay as replay,
  renderLab,
  replayBodies,
  replayedAttempt as attempt,
} from '../../test/labFixtures'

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
})
