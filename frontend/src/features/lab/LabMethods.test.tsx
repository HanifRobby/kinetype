import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { labDefaults, labReplay, renderLab, replayBodies } from '../../test/labFixtures'

describe('Lab method comparison', () => {
  it('keeps the live method on and sends the chosen methods', async () => {
    const user = userEvent.setup()
    const fetchMock = renderLab()
    const group = await screen.findByRole('group', { name: 'Methods compared' })
    const live = within(group).getByRole('checkbox', { name: /Median and MAD/ })

    expect(live).toBeChecked()
    expect(live).toBeDisabled()

    await user.click(within(group).getByRole('checkbox', { name: /Gunetti and Picardi/ }))

    await waitFor(() =>
      expect(replayBodies(fetchMock).at(-1)).toEqual({
        ...labDefaults,
        methods: ['median_mad', 'scaled_manhattan'],
      }),
    )
  })

  it('draws one strip per method against its own threshold', async () => {
    renderLab()

    const strip = await screen.findByRole('img', { name: /Scores of each method/ })

    expect(strip).toHaveAccessibleName(
      'Scores of each method against its own threshold. Median and MAD threshold 0.60, 0 checks differ from Median and MAD. Scaled Manhattan threshold 0.40, 1 checks differ from Median and MAD. Gunetti and Picardi threshold 0.70, 2 checks differ from Median and MAD.',
    )
  })

  it('lists the checks where a method decides unlike the live method', async () => {
    renderLab()

    const table = await screen.findByRole('table', { name: 'Checks where the methods disagree' })
    const rows = within(table).getAllByRole('row').slice(1)

    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Check', 'Median and MAD', 'Scaled Manhattan', 'Gunetti and Picardi'])
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('0.64Verified0.42Verified0.66Not verified')
    expect(rows[1]).toHaveTextContent('No score0.20Not verified0.50Not verified')
  })

  it('says so when every method agrees', async () => {
    renderLab({
      ...labReplay,
      methods: labReplay.methods.map((method) => ({ ...method, disagreements: [] })),
    })

    expect(
      await screen.findByText('The methods agree on every check with these settings.'),
    ).toBeInTheDocument()
  })

  it('asks for a second method when only the live one is chosen', async () => {
    renderLab({ ...labReplay, methods: [labReplay.methods[0]] })

    expect(
      await screen.findByText('Choose another method to compare with Median and MAD.'),
    ).toBeInTheDocument()
  })

  it('notes under a setting which chosen methods ignore it', async () => {
    const user = userEvent.setup()
    renderLab()

    expect(
      await screen.findByText('Not used by Scaled Manhattan and Gunetti and Picardi.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Not used by Median and MAD and Scaled Manhattan.')).toBeInTheDocument()

    await user.click(screen.getByRole('checkbox', { name: /Gunetti and Picardi/ }))

    expect(screen.queryByText(/Not used by Gunetti and Picardi/)).not.toBeInTheDocument()
    expect(screen.getByText('Not used by Scaled Manhattan.')).toBeInTheDocument()
  })

  it('explains each method with its source', async () => {
    renderLab()

    expect(await screen.findByText(/Hampel \(1974\)/)).toBeInTheDocument()
    expect(screen.getByText(/Killourhy and Maxion \(2009\)/)).toBeInTheDocument()
    expect(screen.getByText(/Gunetti and Picardi \(2005\)/)).toBeInTheDocument()
  })

  it('marks the settings a method does not use', async () => {
    renderLab()

    const table = await screen.findByRole('table', { name: 'Settings each method uses' })
    const distanceCap = within(table).getByRole('row', { name: /Distance cap/ })
    const tolerance = within(table).getByRole('row', { name: /Ratio tolerance/ })

    expect(distanceCap).toHaveTextContent('Distance capUsedNot usedNot used')
    expect(tolerance).toHaveTextContent('Ratio toleranceNot usedNot usedUsed')
  })
})
