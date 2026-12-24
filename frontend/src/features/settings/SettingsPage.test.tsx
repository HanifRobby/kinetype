import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../../app/routes'
import type { AdaptiveProfileState, SessionView } from '../../shared/api/types'
import { SessionProvider } from '../../shared/session/SessionProvider'
import { verifiedSession } from '../../test/pageHelpers'
import { jsonResponse } from '../../test/stubApi'

const defaultAdaptive: AdaptiveProfileState = {
  learn_from_verified: false,
  window_size: 15,
  enrollment_count: 5,
  learned_count: 0,
  active_count: 5,
  current_threshold: 0.71,
  profile_pairs: 200,
  changes: [],
}

type Setup = {
  session?: Partial<SessionView>
  adaptiveState?: AdaptiveProfileState
  failAdaptive?: number
  patchResponse?: Promise<Response>
  resetResponse?: Promise<Response>
  exportResponses?: Record<string, Promise<Response> | undefined>
  initialState?: Record<string, unknown>
}

function renderSettings({
  session = {},
  adaptiveState = defaultAdaptive,
  failAdaptive = 0,
  patchResponse,
  resetResponse,
  exportResponses = {},
  initialState,
}: Setup = {}) {
  let adaptiveFailuresLeft = failAdaptive
  let currentAdaptive = adaptiveState

  const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    if (path === '/api/session') {
      return jsonResponse({ ...verifiedSession, ...session })
    }

    if (path === '/api/me') {
      return jsonResponse({
        username: 'ana',
        threshold: 0.71,
        profile_pairs: 200,
        enrolled_at: '2026-12-08T12:00:00Z',
        attempts_total: 0,
        week_checks: 0,
        week_verified: 0,
        history_limit: 2000,
      })
    }

    if (path === '/api/adaptive') {
      if (adaptiveFailuresLeft > 0) {
        adaptiveFailuresLeft -= 1
        return jsonResponse({ detail: 'Server error' }, 500)
      }
      return jsonResponse(currentAdaptive)
    }

    if (path === '/api/adaptive/setting' && init?.method === 'PATCH') {
      if (patchResponse) {
        return patchResponse
      }
      const body = JSON.parse(String(init.body)) as { learn_from_verified: boolean }
      currentAdaptive = { ...currentAdaptive, learn_from_verified: body.learn_from_verified }
      return jsonResponse(currentAdaptive)
    }

    if (path === '/api/adaptive/reset' && init?.method === 'POST') {
      if (resetResponse) {
        return resetResponse
      }
      currentAdaptive = { ...currentAdaptive, learned_count: 0, active_count: 5, changes: [] }
      return jsonResponse(currentAdaptive)
    }

    if (exportResponses[path]) {
      return exportResponses[path]
    }

    return jsonResponse({ detail: 'Server error' }, 500)
  })

  vi.stubGlobal('fetch', fetchMock)

  render(
    <MemoryRouter initialEntries={[{ pathname: '/settings', state: initialState }]}>
      <SessionProvider>
        <AppRoutes />
      </SessionProvider>
    </MemoryRouter>,
  )

  return fetchMock
}

afterEach(() => {
  localStorage.clear()
  document.documentElement.dataset.theme = 'vscode-dark'
})

describe('SettingsPage', () => {
  it('shows all four groups, copy, and targets for a verified user in public mode', async () => {
    renderSettings({
      session: { public: true },
      adaptiveState: { ...defaultAdaptive, learned_count: 3, window_size: 15 },
    })

    expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Account menu for ana' })).toBeInTheDocument()

    const appearance = screen.getByRole('region', { name: 'Appearance' })
    expect(
      within(appearance).getByRole('heading', { level: 2, name: 'Appearance' }),
    ).toBeInTheDocument()
    expect(within(appearance).getByLabelText('Theme')).toBeInTheDocument()
    expect(within(appearance).getByText('Saved in this browser.')).toBeInTheDocument()

    const profile = screen.getByRole('region', { name: 'Typing profile' })
    expect(
      within(profile).getByRole('heading', { level: 2, name: 'Typing profile' }),
    ).toBeInTheDocument()
    expect(
      await within(profile).findByRole('checkbox', { name: 'Learn from verified checks' }),
    ).toBeInTheDocument()
    expect(
      within(profile).getByText(
        'Your profile keeps your first sentences and your latest 10 checks. If someone else is verified by mistake, their typing changes it too.',
      ),
    ).toBeInTheDocument()
    expect(within(profile).getByText('Learned checks')).toBeInTheDocument()
    expect(within(profile).getByText('3 of your samples come from checks.')).toBeInTheDocument()
    expect(
      within(profile).getByRole('button', { name: 'Remove learned checks' }),
    ).toBeInTheDocument()
    expect(within(profile).getByText('Rebuild your profile')).toBeInTheDocument()
    expect(
      within(profile).getByText(
        'Type five new sentences. This deletes your samples and all your checks.',
      ),
    ).toBeInTheDocument()
    expect(within(profile).getByRole('link', { name: 'Rebuild profile' })).toHaveAttribute(
      'href',
      '/rebuild-profile',
    )

    const data = screen.getByRole('region', { name: 'Your data' })
    expect(within(data).getByRole('heading', { level: 2, name: 'Your data' })).toBeInTheDocument()
    expect(within(data).getByText('Everything')).toBeInTheDocument()
    expect(
      within(data).getByText('Samples, key timings, checks and tags, as JSON.'),
    ).toBeInTheDocument()
    expect(within(data).getByRole('button', { name: 'Download data' })).toBeInTheDocument()
    expect(within(data).getByText('Check summary')).toBeInTheDocument()
    expect(within(data).getByText('One line for each check, as CSV.')).toBeInTheDocument()
    expect(within(data).getByRole('button', { name: 'Download summary' })).toBeInTheDocument()
    expect(within(data).getByRole('link', { name: 'How your data is used' })).toHaveAttribute(
      'href',
      '/privacy',
    )

    const account = screen.getByRole('region', { name: 'Account' })
    expect(within(account).getByRole('heading', { level: 2, name: 'Account' })).toBeInTheDocument()
    expect(within(account).getByText('Password')).toBeInTheDocument()
    expect(
      within(account).getByText('A change signs you out on your other devices.'),
    ).toBeInTheDocument()
    expect(within(account).getByRole('link', { name: 'Change password' })).toHaveAttribute(
      'href',
      '/change-password',
    )
    expect(
      within(account).getByText(
        'Deletes your account and all your typing data. It cannot be undone.',
      ),
    ).toBeInTheDocument()
    const deleteLink = within(account).getByRole('link', { name: 'Delete account' })
    expect(deleteLink).toHaveAttribute('href', '/delete-account')
    expect(deleteLink.className).toMatch(/dangerOutline/)
  })

  it('uses singular copy when one sample comes from a check', async () => {
    renderSettings({
      adaptiveState: { ...defaultAdaptive, learned_count: 1 },
    })

    expect(await screen.findByText('1 of your samples comes from a check.')).toBeInTheDocument()
  })

  it('shows local rebuild copy and hides learned checks when learned_count is 0', async () => {
    renderSettings({
      session: { public: false },
      adaptiveState: { ...defaultAdaptive, learned_count: 0 },
    })

    expect(
      await screen.findByText(
        'Type five new sentences. This deletes your samples and learned checks.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText('Learned checks')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove learned checks' })).not.toBeInTheDocument()
  })

  it('shows limited settings with the account menu when not enrolled', async () => {
    const fetchMock = renderSettings({ session: { stage: 'password_ok', enrolled: false } })

    expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Account menu for ana' })).toBeInTheDocument()
    expect(screen.getByLabelText('Theme')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'How your data is used' })).toHaveAttribute(
      'href',
      '/privacy',
    )
    expect(screen.getByRole('link', { name: 'Delete account' })).toHaveAttribute(
      'href',
      '/delete-account',
    )

    expect(screen.queryByRole('heading', { name: 'Typing profile' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Download data' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Download summary' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Change password' })).not.toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalledWith('/api/adaptive', expect.anything())
  })

  it('shows limited settings with pending header when enrolled but not verified', async () => {
    const fetchMock = renderSettings({ session: { stage: 'password_ok', enrolled: true } })

    expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument()
    expect(screen.getByText('Signing in as ana')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
    expect(screen.getByLabelText('Theme')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'How your data is used' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Delete account' })).toBeInTheDocument()

    expect(screen.queryByRole('heading', { name: 'Typing profile' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Download data' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Change password' })).not.toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalledWith('/api/adaptive', expect.anything())
  })

  it('redirects anonymous users to sign in', async () => {
    renderSettings({ session: { stage: 'anonymous', username: null, enrolled: false } })

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
  })

  it('toggles learning with pending state and updates from the server answer', async () => {
    let resolvePatch: (response: Response) => void = () => undefined
    const fetchMock = renderSettings({
      patchResponse: new Promise((resolve) => {
        resolvePatch = resolve
      }),
    })
    const user = userEvent.setup()

    const checkbox = await screen.findByRole('checkbox', { name: 'Learn from verified checks' })
    expect(checkbox).not.toBeChecked()

    await user.click(checkbox)

    expect(checkbox).toBeDisabled()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/adaptive/setting',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ learn_from_verified: true }),
      }),
    )

    resolvePatch(jsonResponse({ ...defaultAdaptive, learn_from_verified: true, window_size: 20 }))

    expect(await screen.findByText(/latest 15 checks/)).toBeInTheDocument()
    expect(checkbox).toBeChecked()
    expect(checkbox).toBeEnabled()
  })

  it('shows an alert when toggling learning fails', async () => {
    renderSettings({
      patchResponse: Promise.resolve(jsonResponse({ detail: 'boom' }, 500)),
    })
    const user = userEvent.setup()

    const checkbox = await screen.findByRole('checkbox', { name: 'Learn from verified checks' })
    await user.click(checkbox)

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong. Try again.')
    expect(checkbox).not.toBeChecked()
    expect(checkbox).toBeEnabled()
  })

  it('removes learned checks with pending state and hides the row afterward', async () => {
    let resolveReset: (response: Response) => void = () => undefined
    const fetchMock = renderSettings({
      adaptiveState: { ...defaultAdaptive, learned_count: 2 },
      resetResponse: new Promise((resolve) => {
        resolveReset = resolve
      }),
    })
    const user = userEvent.setup()

    const button = await screen.findByRole('button', { name: 'Remove learned checks' })
    await user.click(button)

    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-busy', 'true')
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/adaptive/reset',
      expect.objectContaining({ method: 'POST' }),
    )

    resolveReset(jsonResponse({ ...defaultAdaptive, learned_count: 0 }))

    const checkbox = await screen.findByRole('checkbox', { name: 'Learn from verified checks' })
    expect(screen.queryByRole('button', { name: 'Remove learned checks' })).not.toBeInTheDocument()
    expect(checkbox).toHaveFocus()
  })

  it('shows an alert when removing learned checks fails', async () => {
    renderSettings({
      adaptiveState: { ...defaultAdaptive, learned_count: 2 },
      resetResponse: Promise.resolve(jsonResponse({ detail: 'boom' }, 500)),
    })
    const user = userEvent.setup()

    const button = await screen.findByRole('button', { name: 'Remove learned checks' })
    await user.click(button)

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong. Try again.')
    expect(button).toBeEnabled()
  })

  it('keeps adaptive load errors inside the Typing profile group and allows retry', async () => {
    renderSettings({ failAdaptive: 1 })
    const user = userEvent.setup()

    const profileGroup = await screen.findByRole('region', { name: 'Typing profile' })
    expect(await within(profileGroup).findByRole('alert')).toBeInTheDocument()
    expect(screen.getByLabelText('Theme')).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Download data' })).toBeEnabled()
    expect(screen.getByRole('link', { name: 'Delete account' })).toBeInTheDocument()

    await user.click(within(profileGroup).getByRole('button', { name: 'Try again' }))

    expect(
      await within(profileGroup).findByRole('checkbox', { name: 'Learn from verified checks' }),
    ).toBeInTheDocument()
  })

  it('lets the user change theme with Dark and Light groups and saves it', async () => {
    renderSettings()
    const user = userEvent.setup()

    const select = await screen.findByRole('combobox', { name: 'Theme' })
    const groups = within(select).getAllByRole('group')
    expect(groups.map((group) => group.getAttribute('label'))).toEqual(['Dark', 'Light'])

    await user.selectOptions(select, 'Catppuccin Latte')

    expect(document.documentElement.dataset.theme).toBe('catppuccin-latte')
    expect(localStorage.getItem('kinetype-theme')).toBe('catppuccin-latte')
    expect(select).toHaveValue('catppuccin-latte')
  })

  it('downloads JSON and CSV exports and shows 429 busy message', async () => {
    const detail = 'Another replay or download is running. Try again soon.'
    const fetchMock = renderSettings({
      exportResponses: {
        '/api/export.json': Promise.resolve(jsonResponse({ detail }, 429)),
        '/api/export.csv': Promise.resolve(
          new Response('id,score\n1,0.82\n', {
            headers: {
              'Content-Disposition': 'attachment; filename="kinetype-summary.csv"',
            },
          }),
        ),
      },
    })
    URL.createObjectURL = vi.fn(() => 'blob:file')
    URL.revokeObjectURL = vi.fn()
    const savedNames: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      savedNames.push(this.download)
    })
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: 'Download data' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(detail)

    await user.click(screen.getByRole('button', { name: 'Download summary' }))
    expect(fetchMock).toHaveBeenCalledWith('/api/export.csv', expect.anything())
    expect(savedNames).toEqual(['kinetype-summary.csv'])
    vi.restoreAllMocks()
  })

  it('displays a status notice passed via navigation state', async () => {
    renderSettings({
      initialState: { notice: 'Your password is changed. Your other devices are signed out.' },
    })

    const notice = await screen.findByText(
      'Your password is changed. Your other devices are signed out.',
    )
    expect(notice).toHaveAttribute('role', 'status')
  })
})
