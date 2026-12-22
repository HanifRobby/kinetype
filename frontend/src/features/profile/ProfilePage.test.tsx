import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import type {
  AdaptiveProfileState,
  AttemptResult,
  AttemptSummary,
  PairComparisonView,
  ProfileSummary,
  SampleSummary,
} from '../../shared/api/types'
import { SessionProvider } from '../../shared/session/SessionProvider'
import { jsonResponse } from '../../test/stubApi'
import { ProfilePage } from './ProfilePage'

const dayMs = 24 * 60 * 60 * 1000

function daysAgo(days: number) {
  return new Date(Date.now() - days * dayMs).toISOString()
}

const profile: ProfileSummary = {
  username: 'ana',
  threshold: 0.712,
  profile_pairs: 312,
  enrolled_at: '2026-12-08T12:00:00Z',
  attempts_total: 4,
  week_checks: 3,
  week_verified: 2,
  history_limit: 2000,
}

const attempts: AttemptSummary[] = [
  { id: 9, created_at: daysAgo(1), score: 0.82, accepted: true, tags: [], label: 'owner' },
  {
    id: 8,
    created_at: daysAgo(2),
    score: 0.43,
    accepted: false,
    tags: ['tired'],
    label: 'someone_else',
  },
  { id: 7, created_at: daysAgo(3), score: 0.77, accepted: true, tags: [], label: 'owner' },
  {
    id: 6,
    created_at: daysAgo(10),
    score: 0.79,
    accepted: true,
    tags: ['tired', 'cold-hands'],
    label: 'owner',
  },
]

function pair(label: string, distance: number): PairComparisonView {
  return { pair_code: label, label, you_ms: 120, usual_ms: 110, spread_ms: 10, distance }
}

function attemptResult(id: number, score: number, pairs: PairComparisonView[]): AttemptResult {
  return {
    id,
    created_at: daysAgo(1),
    score,
    threshold: 0.71,
    accepted: score >= 0.71,
    label: id === 8 ? 'someone_else' : 'owner',
    shared_pairs: pairs.length,
    pairs_within_range: pairs.filter((item) => item.distance <= 1).length,
    pace_ratio: 1,
    pairs,
  }
}

const tenPairs = [
  pair('t→h', 0.4),
  pair('i→n', 1.6),
  pair('o→n', 0.1),
  pair('a→t', 2.5),
  pair('h→e', 0.6),
  pair('e→r', 0.3),
  pair('a→n', 0.2),
  pair('r→e', 0.9),
  pair('s→t', 0.05),
  pair('n→d', 0.01),
]

const details: Record<string, AttemptResult> = {
  '/api/attempts/9': attemptResult(9, 0.82, tenPairs),
  '/api/attempts/8': attemptResult(8, 0.43, [pair('q→u', 3)]),
}

const samples: SampleSummary[] = [
  { id: 31, created_at: '2026-12-08T11:50:00Z', sentence: 'The quick fox', key_count: 52 },
  { id: 32, created_at: '2026-12-08T11:52:00Z', sentence: 'A calm river', key_count: 48 },
]

const defaultAdaptive: AdaptiveProfileState = {
  learn_from_verified: false,
  window_size: 15,
  enrollment_count: 5,
  learned_count: 0,
  active_count: 5,
  current_threshold: 0.712,
  profile_pairs: 312,
  changes: [],
}

type Setup = {
  attemptList?: AttemptSummary[]
  profileOverrides?: Partial<ProfileSummary>
  adaptiveState?: AdaptiveProfileState
  failMe?: number
  isPublic?: boolean
  deleteResponse?: Promise<Response>
  listLimit?: number
  refuseTags?: string
  onAdaptivePatch?: (enabled: boolean) => AdaptiveProfileState
  onAdaptiveReset?: () => AdaptiveProfileState
}

function renderProfile({
  attemptList = attempts,
  profileOverrides = {},
  adaptiveState = defaultAdaptive,
  failMe = 0,
  isPublic = false,
  deleteResponse = Promise.resolve(new Response(null, { status: 204 })),
  listLimit,
  refuseTags,
  onAdaptivePatch,
  onAdaptiveReset,
}: Setup = {}) {
  let meFailuresLeft = failMe
  const tagsById = new Map(attemptList.map((attempt) => [attempt.id, attempt.tags]))
  const withTags = (list: AttemptSummary[]) =>
    list.map((attempt) => ({ ...attempt, tags: tagsById.get(attempt.id) ?? [] }))
  const profileForTest = { ...profile, ...profileOverrides }

  const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    if (path === '/api/session') {
      return jsonResponse({
        stage: 'verified',
        username: 'ana',
        enrolled: true,
        public: isPublic,
      })
    }

    if (path === '/api/me') {
      if (meFailuresLeft > 0) {
        meFailuresLeft -= 1
        return jsonResponse({ detail: 'Server error' }, 500)
      }
      return jsonResponse(profileForTest)
    }

    if (path === '/api/adaptive') {
      return jsonResponse(adaptiveState)
    }

    if (path === '/api/adaptive/setting' && init?.method === 'PATCH') {
      const body = JSON.parse(String(init.body)) as { learn_from_verified: boolean }
      return jsonResponse(
        onAdaptivePatch
          ? onAdaptivePatch(body.learn_from_verified)
          : { ...adaptiveState, learn_from_verified: body.learn_from_verified },
      )
    }

    if (path === '/api/adaptive/reset' && init?.method === 'POST') {
      return jsonResponse(
        onAdaptiveReset
          ? onAdaptiveReset()
          : { ...adaptiveState, learned_count: 0, active_count: 5, changes: [] },
      )
    }

    if (path === '/api/inspect/samples') {
      return jsonResponse(samples)
    }

    if (path === '/api/attempts') {
      return jsonResponse(withTags(attemptList).slice(0, listLimit))
    }

    if (path.startsWith('/api/attempts?tag=')) {
      const tag = new URLSearchParams(path.split('?')[1]).get('tag') ?? ''
      const tagged = withTags(attemptList).filter((attempt) => attempt.tags.includes(tag))
      return jsonResponse(tagged.slice(0, listLimit))
    }

    if (path === '/api/trend') {
      return jsonResponse(withTags(attemptList).reverse())
    }

    const tagsPath = /^\/api\/attempts\/(\d+)\/tags$/.exec(path)
    if (tagsPath && init?.method === 'PUT') {
      if (refuseTags) {
        return jsonResponse({ detail: refuseTags }, 422)
      }
      const { tags } = JSON.parse(String(init.body)) as { tags: string[] }
      tagsById.set(Number(tagsPath[1]), tags)
      return jsonResponse({ tags })
    }

    if (path === '/api/enroll' && init?.method === 'DELETE') {
      return deleteResponse
    }

    return details[path] ? jsonResponse(details[path]) : jsonResponse({ detail: 'Not found' }, 404)
  })
  vi.stubGlobal('fetch', fetchMock)

  render(
    <MemoryRouter initialEntries={['/profile']}>
      <SessionProvider>
        <Routes>
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/enroll" element={<h1>Enroll</h1>} />
          <Route path="/rebuild-profile" element={<h1>Confirm the rebuild</h1>} />
        </Routes>
      </SessionProvider>
    </MemoryRouter>,
  )

  return fetchMock
}

function pairLabels() {
  const table = screen.getByRole('table', { name: 'Key pairs in this check' })
  return within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[0].textContent)
}

describe('ProfilePage', () => {
  it('shows the profile stats and the practice check link', async () => {
    renderProfile()

    expect(await screen.findByText('0.71')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Your typing profile' })).toBeInTheDocument()
    expect(screen.getByText(/Built from 5 sentences on 8 Dec 2026/)).toBeInTheDocument()
    expect(screen.getByText('312')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Run a practice check' })).toHaveAttribute(
      'href',
      '/challenge',
    )
  })

  it('labels who typed each check and offers to let someone else try', async () => {
    renderProfile()

    expect(await screen.findByRole('button', { name: /You · score 0\.82/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Someone else · score 0\.43/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Let someone else try' })).toHaveAttribute(
      'href',
      '/someone-else',
    )
  })

  it('shows the weekly counts from the profile, not from the listed checks', async () => {
    renderProfile({ profileOverrides: { week_checks: 40, week_verified: 31, attempts_total: 90 } })

    const stat = await screen.findByText('Verified this week')

    expect(stat.nextElementSibling).toHaveTextContent('31 of 40')
  })

  it('says how many checks are listed when there are more', async () => {
    renderProfile({ profileOverrides: { attempts_total: 57 } })

    expect(await screen.findByText('Showing the latest 4 of 57 checks')).toBeInTheDocument()
  })

  it('says how many tagged checks are listed when the tag filter is capped', async () => {
    renderProfile({ listLimit: 1 })
    const user = userEvent.setup()

    await user.selectOptions(await screen.findByLabelText('Filter by tag'), 'tired')

    expect(await screen.findByText('Showing the latest 1 of 2 tagged checks')).toBeInTheDocument()
  })

  it('does not say how many checks are listed when all are shown', async () => {
    renderProfile()

    await screen.findByText('Verified this week')

    expect(screen.queryByText(/Showing the latest/)).not.toBeInTheDocument()
  })

  it('selected attempt row has aria-current', async () => {
    const fetchMock = renderProfile()
    const user = userEvent.setup()

    const newest = await screen.findByRole('button', { name: /score 0\.82/ })
    const older = screen.getByRole('button', { name: /score 0\.43/ })

    expect(newest).toHaveAttribute('aria-current', 'true')
    expect(older).not.toHaveAttribute('aria-current')
    expect(
      await screen.findByRole('heading', { name: 'Why this check scored 0.82' }),
    ).toBeInTheDocument()

    await user.click(older)

    expect(older).toHaveAttribute('aria-current', 'true')
    expect(newest).not.toHaveAttribute('aria-current')
    expect(
      await screen.findByRole('heading', { name: 'Why this check scored 0.43' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Distance is how far they were from your usual pause/),
    ).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('/api/attempts/8', expect.anything())
    expect(pairLabels()).toEqual(['q→u'])
    expect(screen.getByText('far off')).toBeInTheDocument()
  })

  it('links the selected check to its keystrokes', async () => {
    renderProfile()

    await screen.findByRole('heading', { name: 'Why this check scored 0.82' })

    expect(screen.getByRole('link', { name: 'Inspect keystrokes' })).toHaveAttribute(
      'href',
      '/inspect/attempt/9',
    )
  })

  it('lists the enrollment samples with links to their keystrokes', async () => {
    renderProfile()

    const list = await screen.findByRole('region', { name: 'Enrollment samples' })

    expect(await within(list).findByText('The quick fox')).toBeInTheDocument()
    expect(within(list).getByText(/52 keys/)).toBeInTheDocument()
    expect(
      within(list).getByRole('link', { name: 'Inspect keystrokes of sample 2' }),
    ).toHaveAttribute('href', '/inspect/sample/32')
  })

  it('show all reveals every pair', async () => {
    renderProfile()
    const user = userEvent.setup()

    await screen.findByRole('heading', { name: 'Why this check scored 0.82' })

    expect(pairLabels()).toEqual(['a→t', 'i→n', 'r→e', 'h→e', 't→h', 'e→r', 'a→n', 'o→n'])
    expect(screen.getByText(/Showing 8 of 10 key pairs/)).toBeInTheDocument()
    expect(screen.getByText('far off')).toBeInTheDocument()
    expect(screen.getByText('a bit off')).toBeInTheDocument()
    expect(screen.getAllByText('normal')).toHaveLength(6)

    await user.click(screen.getByRole('button', { name: 'Show all' }))

    expect(pairLabels()).toHaveLength(10)
    expect(pairLabels().slice(-2)).toEqual(['s→t', 'n→d'])
    expect(screen.getByText(/Showing 10 of 10 key pairs/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Show fewer' }))

    expect(pairLabels()).toHaveLength(8)
  })

  it('shows the empty state when there are no checks', async () => {
    renderProfile({ attemptList: [] })

    expect(
      await screen.findByText(
        'No checks yet. Run a practice check to see how your typing compares.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('shows an error with retry when the profile cannot load', async () => {
    renderProfile({ failMe: 1 })
    const user = userEvent.setup()

    expect(await screen.findByRole('alert')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByText('312')).toBeInTheDocument()
  })

  it('rebuild your profile deletes the profile and goes to enroll', async () => {
    const fetchMock = renderProfile()
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Rebuild your profile' }))

    expect(await screen.findByRole('heading', { name: 'Enroll' })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/enroll',
      expect.objectContaining({ method: 'DELETE' }),
    )
  })

  it('asks for a confirmation before the rebuild on a public server', async () => {
    const fetchMock = renderProfile({ isPublic: true })
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Rebuild your profile' }))

    expect(await screen.findByRole('heading', { name: 'Confirm the rebuild' })).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalledWith('/api/enroll', expect.anything())
  })

  it('shows an alert when the rebuild fails', async () => {
    renderProfile({
      deleteResponse: Promise.resolve(jsonResponse({ detail: 'Server error' }, 500)),
    })
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Rebuild your profile' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong. Try again.')
    expect(screen.getByRole('heading', { name: 'Your typing profile' })).toBeInTheDocument()
  })

  it('disables rebuild your profile while the rebuild is pending', async () => {
    let finishDelete: (response: Response) => void = () => undefined
    renderProfile({
      deleteResponse: new Promise((resolve) => {
        finishDelete = resolve
      }),
    })
    const user = userEvent.setup()
    const rebuild = await screen.findByRole('button', { name: 'Rebuild your profile' })

    await user.click(rebuild)

    expect(rebuild).toBeDisabled()

    finishDelete(new Response(null, { status: 204 }))

    expect(await screen.findByRole('heading', { name: 'Enroll' })).toBeInTheDocument()
  })

  it('says the history limit when there are more checks than it holds', async () => {
    renderProfile({ profileOverrides: { attempts_total: 2001 } })

    expect(
      await screen.findByText('The trend and the lab use your latest 2,000 checks.'),
    ).toBeInTheDocument()
  })

  it('does not mention the history limit when every check fits', async () => {
    renderProfile({ profileOverrides: { attempts_total: 2000 } })

    await screen.findByText('Verified this week')

    expect(screen.queryByText(/use your latest/)).not.toBeInTheDocument()
  })

  it('offers the json and csv data downloads', async () => {
    renderProfile()

    expect(
      await screen.findByRole('button', { name: 'Download my data (JSON)' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Check summary (CSV)' })).toBeInTheDocument()
  })

  it('links to the change password page above account delete', async () => {
    renderProfile()

    const changeLink = await screen.findByRole('link', { name: 'Change my password' })
    const deleteLink = screen.getByRole('link', { name: 'Delete my account' })

    expect(changeLink).toHaveAttribute('href', '/change-password')
    expect(deleteLink).toHaveAttribute('href', '/delete-account')
    expect(changeLink.compareDocumentPosition(deleteLink)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('filters the recent checks by tag', async () => {
    const fetchMock = renderProfile()
    const user = userEvent.setup()

    await user.selectOptions(await screen.findByLabelText('Filter by tag'), 'tired')

    expect(fetchMock).toHaveBeenCalledWith('/api/attempts?tag=tired', expect.anything())
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /score 0\.82/ })).not.toBeInTheDocument(),
    )
    expect(screen.getByRole('button', { name: /score 0\.43/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /score 0\.79/ })).toBeInTheDocument()
  })

  it('adds a lowercase tag to the selected check', async () => {
    const fetchMock = renderProfile()
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText('Add a tag'), ' Laptop-Keyboard ')
    await user.click(screen.getByRole('button', { name: 'Add tag' }))

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/attempts/9/tags',
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({ tags: ['laptop-keyboard'] }),
      }),
    )
    expect(
      await screen.findByRole('button', { name: 'Remove tag laptop-keyboard' }),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Add a tag')).toHaveValue('')
    expect(screen.getByLabelText('Add a tag')).toHaveAttribute('maxlength', '64')
  })

  it('asks to remove a tag before adding one when a check has five', async () => {
    renderProfile({
      attemptList: attempts.map((attempt) =>
        attempt.id === 9
          ? { ...attempt, tags: ['tired', 'cold-hands', 'laptop', 'evening', 'coffee'] }
          : attempt,
      ),
    })

    expect(
      await screen.findByText('A check can have up to 5 tags. Remove one to add another.'),
    ).toBeInTheDocument()
    expect(screen.queryByLabelText('Add a tag')).not.toBeInTheDocument()
  })

  it('removes a tag from the selected check', async () => {
    const fetchMock = renderProfile()
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: /score 0\.43/ }))
    await user.click(await screen.findByRole('button', { name: 'Remove tag tired' }))

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/attempts/8/tags',
      expect.objectContaining({ method: 'PUT', body: JSON.stringify({ tags: [] }) }),
    )
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Remove tag tired' })).not.toBeInTheDocument(),
    )
  })

  it('shows why the server refused a tag and keeps the draft', async () => {
    renderProfile({ refuseTags: 'Each tag has up to 24 letters, numbers and dashes.' })
    const user = userEvent.setup()

    await user.type(await screen.findByLabelText('Add a tag'), 'two words')
    await user.click(screen.getByRole('button', { name: 'Add tag' }))

    expect(
      await screen.findByText('Each tag has up to 24 letters, numbers and dashes.'),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Add a tag')).toHaveValue('two words')
  })

  it('lists every check of the trend in a table and selects one', async () => {
    renderProfile()
    const user = userEvent.setup()

    const table = await screen.findByRole('table', { name: 'Score of each check over time' })
    const rows = within(table).getAllByRole('row').slice(1)

    expect(rows).toHaveLength(4)
    expect(rows[2]).toHaveTextContent('0.43')
    expect(rows[2]).toHaveTextContent('Not verified')
    expect(rows[0]).toHaveTextContent('tired, cold-hands')

    await user.click(within(rows[2]).getByRole('button'))

    expect(
      await screen.findByRole('heading', { name: 'Why this check scored 0.43' }),
    ).toBeInTheDocument()
  })

  it('keeps the active tag in the filter after its last check loses it', async () => {
    renderProfile({ attemptList: attempts.slice(0, 2) })
    const user = userEvent.setup()

    await user.selectOptions(await screen.findByLabelText('Filter by tag'), 'tired')
    await user.click(await screen.findByRole('button', { name: 'Remove tag tired' }))

    expect(await screen.findByText('No checks have this tag.')).toBeInTheDocument()
    expect(screen.getByLabelText('Filter by tag')).toHaveValue('tired')
  })

  it('shows the adaptive learning toggle, poisoning explanation, and updates the setting', async () => {
    const user = userEvent.setup()
    const fetchMock = renderProfile()

    const checkbox = await screen.findByRole('checkbox', { name: 'Learn from verified checks' })
    expect(checkbox).not.toBeChecked()
    expect(screen.getByText(/poison your profile/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reset to enrollment only' })).toBeDisabled()

    await user.click(checkbox)

    expect(checkbox).toBeChecked()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/adaptive/setting',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ learn_from_verified: true }),
      }),
    )
  })

  it('lists profile change history and resets learned samples to enrollment only', async () => {
    const user = userEvent.setup()
    renderProfile({
      adaptiveState: {
        learn_from_verified: true,
        window_size: 15,
        enrollment_count: 5,
        learned_count: 1,
        active_count: 6,
        current_threshold: 0.74,
        profile_pairs: 325,
        changes: [
          {
            id: 1,
            attempt_id: 9,
            created_at: daysAgo(1),
            threshold_before: 0.71,
            threshold_after: 0.74,
            sentence: 'The quick brown fox',
          },
        ],
      },
      onAdaptiveReset: () => ({
        learn_from_verified: true,
        window_size: 15,
        enrollment_count: 5,
        learned_count: 0,
        active_count: 5,
        current_threshold: 0.712,
        profile_pairs: 312,
        changes: [],
      }),
    })

    const changesTable = await screen.findByRole('table', { name: 'Profile changes' })
    expect(within(changesTable).getByText('0.71 → 0.74')).toBeInTheDocument()
    expect(within(changesTable).getByRole('link', { name: /Check #9/ })).toHaveAttribute(
      'href',
      '/inspect/attempt/9',
    )

    const resetButton = screen.getByRole('button', { name: 'Reset to enrollment only' })
    expect(resetButton).toBeEnabled()

    await user.click(resetButton)

    expect(await screen.findByText('No learned checks yet.')).toBeInTheDocument()
    expect(resetButton).toBeDisabled()
  })
})
