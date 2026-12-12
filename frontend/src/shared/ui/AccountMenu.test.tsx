import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { SessionProvider } from '../session/SessionProvider'
import { AccountMenu } from './AccountMenu'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status })
}

type StubOptions = {
  profileStatus?: number
  profileResponses?: Array<Promise<Response>>
  deleteResponse?: Promise<Response>
}

function profileResponse(enrolledAt: string, status = 200) {
  return jsonResponse({ username: 'nadia', enrolled_at: enrolledAt }, status)
}

function stubApi(
  stage: string,
  {
    profileStatus = 200,
    profileResponses = [],
    deleteResponse = Promise.resolve(new Response(null, { status: 204 })),
  }: StubOptions = {},
) {
  let currentStage = stage
  let profileCalls = 0

  const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    if (path === '/api/session') {
      return jsonResponse({ stage: currentStage, username: 'nadia', enrolled: true })
    }

    if (path === '/api/me') {
      const queued = profileResponses[profileCalls]
      profileCalls += 1
      return queued ?? profileResponse('2026-12-08T12:00:00Z', profileStatus)
    }

    if (path === '/api/enroll' && init?.method === 'DELETE') {
      await deleteResponse
      currentStage = 'password_ok'
    }

    return new Response(null, { status: 204 })
  })

  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function renderMenu() {
  render(
    <MemoryRouter initialEntries={['/profile']}>
      <SessionProvider>
        <Routes>
          <Route path="/" element={<h1>Landing</h1>} />
          <Route path="/enroll" element={<h1>Enroll</h1>} />
          <Route
            path="/profile"
            element={
              <>
                <button type="button">Before</button>
                <AccountMenu />
                <button type="button">After</button>
              </>
            }
          />
        </Routes>
      </SessionProvider>
    </MemoryRouter>,
  )
}

async function openMenu() {
  const user = userEvent.setup()
  renderMenu()
  const trigger = await screen.findByRole('button', { name: 'Account menu for nadia' })

  trigger.focus()
  await user.keyboard('{Enter}')

  return { user, trigger }
}

describe('AccountMenu', () => {
  it('account menu opens with Enter and closes with Escape', async () => {
    stubApi('verified')
    const { user, trigger } = await openMenu()

    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('menu')).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Your profile' })).toHaveFocus()

    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('menuitem', { name: 'Rebuild typing profile' })).toHaveFocus()

    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('menuitem', { name: 'Sign out' })).toHaveFocus()

    await user.keyboard('{ArrowUp}')
    expect(screen.getByRole('menuitem', { name: 'Rebuild typing profile' })).toHaveFocus()

    await user.keyboard('{Escape}')

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).toHaveFocus()
  })

  it('opens from the closed trigger with ArrowDown and focuses the first item', async () => {
    stubApi('verified')
    const user = userEvent.setup()
    renderMenu()
    const trigger = await screen.findByRole('button', { name: 'Account menu for nadia' })

    trigger.focus()
    await user.keyboard('{ArrowDown}')

    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('menuitem', { name: 'Your profile' })).toHaveFocus()
  })

  it('opens from the closed trigger with ArrowUp and focuses the last item', async () => {
    stubApi('verified')
    const user = userEvent.setup()
    renderMenu()
    const trigger = await screen.findByRole('button', { name: 'Account menu for nadia' })

    trigger.focus()
    await user.keyboard('{ArrowUp}')

    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('menuitem', { name: 'Sign out' })).toHaveFocus()
  })

  it('closes on outside click and shows settings as disabled', async () => {
    stubApi('verified')
    const user = userEvent.setup()
    renderMenu()

    await user.click(await screen.findByRole('button', { name: 'Account menu for nadia' }))

    expect(screen.getByRole('menuitem', { name: /Settings/ })).toBeDisabled()
    expect(screen.getByText('Soon')).toBeInTheDocument()

    await user.click(document.body)

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('hides your profile and rebuild typing profile before the session is verified', async () => {
    stubApi('password_ok')
    const user = userEvent.setup()
    renderMenu()

    await user.click(await screen.findByRole('button', { name: 'Account menu for nadia' }))

    expect(screen.queryByRole('menuitem', { name: 'Your profile' })).not.toBeInTheDocument()
    expect(
      screen.queryByRole('menuitem', { name: 'Rebuild typing profile' }),
    ).not.toBeInTheDocument()
  })

  it('rebuild deletes the profile, refreshes the session and goes to enroll', async () => {
    const fetchMock = stubApi('verified')
    const user = userEvent.setup()
    renderMenu()

    await user.click(await screen.findByRole('button', { name: 'Account menu for nadia' }))
    await user.click(screen.getByRole('menuitem', { name: 'Rebuild typing profile' }))

    expect(await screen.findByRole('heading', { name: 'Enroll' })).toBeInTheDocument()

    const paths = fetchMock.mock.calls.map(([path]) => path)
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/enroll',
      expect.objectContaining({ method: 'DELETE' }),
    )
    expect(paths.slice(paths.indexOf('/api/enroll'))).toContain('/api/session')
  })

  it('sign out calls logout and goes to landing', async () => {
    const fetchMock = stubApi('verified')
    const user = userEvent.setup()
    renderMenu()

    await user.click(await screen.findByRole('button', { name: 'Account menu for nadia' }))
    await user.click(screen.getByRole('menuitem', { name: 'Sign out' }))

    expect(await screen.findByRole('heading', { name: 'Landing' })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/logout',
      expect.objectContaining({ method: 'POST' }),
    )
  })

  it('Home and End move focus to the first and last item', async () => {
    stubApi('verified')
    const { user } = await openMenu()

    await user.keyboard('{End}')
    expect(screen.getByRole('menuitem', { name: 'Sign out' })).toHaveFocus()

    await user.keyboard('{Home}')
    expect(screen.getByRole('menuitem', { name: 'Your profile' })).toHaveFocus()
  })

  it('ArrowDown on the last item wraps to the first and ArrowUp wraps back', async () => {
    stubApi('verified')
    const { user } = await openMenu()

    await user.keyboard('{ArrowUp}')
    expect(screen.getByRole('menuitem', { name: 'Sign out' })).toHaveFocus()

    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('menuitem', { name: 'Your profile' })).toHaveFocus()
  })

  it('links the trigger to the open menu with aria-controls', async () => {
    stubApi('verified')
    const { trigger } = await openMenu()

    const menu = screen.getByRole('menu')

    expect(trigger).toHaveAttribute('aria-controls', menu.id)
    expect(menu).toHaveAccessibleName('Account menu for nadia')
  })

  it('does not point aria-controls at a menu that is closed', async () => {
    stubApi('verified')
    renderMenu()

    const trigger = await screen.findByRole('button', { name: 'Account menu for nadia' })

    expect(trigger).not.toHaveAttribute('aria-controls')
  })

  it('Tab closes the menu and moves focus on from the trigger', async () => {
    stubApi('verified')
    const { user } = await openMenu()

    await user.tab()

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'After' })).toHaveFocus()
  })

  it('Shift+Tab closes the menu and moves focus back from the trigger', async () => {
    stubApi('verified')
    const { user } = await openMenu()

    await user.tab({ shift: true })

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Before' })).toHaveFocus()
  })

  it('shows when the profile was built under the username', async () => {
    stubApi('verified')
    await openMenu()

    expect(await screen.findByText('Profile built 8 Dec 2026')).toBeInTheDocument()
  })

  it('hides the profile built date when no profile is built yet', async () => {
    const fetchMock = stubApi('password_ok')
    await openMenu()

    expect(screen.queryByText(/Profile built/)).not.toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalledWith('/api/me', expect.anything())
  })

  it('hides the profile built date when the profile cannot load', async () => {
    const fetchMock = stubApi('verified', { profileStatus: 500 })
    await openMenu()

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/me', expect.anything()))

    expect(screen.queryByText(/Profile built/)).not.toBeInTheDocument()
  })

  it('keeps focus in the menu while the profile rebuilds', async () => {
    let finishDelete = () => {}
    const deleteResponse = new Promise<Response>((resolve) => {
      finishDelete = () => resolve(new Response(null, { status: 204 }))
    })
    const fetchMock = stubApi('verified', { deleteResponse })
    const { user, trigger } = await openMenu()

    await user.keyboard('{ArrowDown}{Enter}')
    const rebuild = screen.getByRole('menuitem', { name: 'Rebuild typing profile' })

    expect(rebuild).toHaveAttribute('aria-disabled', 'true')
    expect(rebuild).toHaveFocus()

    await user.keyboard('{Enter}')
    await user.keyboard('{ArrowDown}')

    expect(screen.getByRole('menuitem', { name: 'Sign out' })).toHaveFocus()

    await user.keyboard('{ArrowUp}{ArrowUp}{ArrowDown}{Escape}')

    expect(trigger).toHaveFocus()
    expect(fetchMock.mock.calls.filter(([path]) => path === '/api/enroll')).toHaveLength(1)

    finishDelete()
    expect(await screen.findByRole('heading', { name: 'Enroll' })).toBeInTheDocument()
  })

  it('does not show an old profile date while the new one loads', async () => {
    let finishSecondLoad = () => {}
    const secondLoad = new Promise<Response>((resolve) => {
      finishSecondLoad = () => resolve(profileResponse('2026-12-11T12:00:00Z'))
    })
    stubApi('verified', {
      profileResponses: [Promise.resolve(profileResponse('2026-12-08T12:00:00Z')), secondLoad],
    })
    const { user } = await openMenu()

    expect(await screen.findByText('Profile built 8 Dec 2026')).toBeInTheDocument()

    await user.keyboard('{Escape}{Enter}')

    expect(screen.queryByText(/Profile built/)).not.toBeInTheDocument()

    finishSecondLoad()

    expect(await screen.findByText('Profile built 11 Dec 2026')).toBeInTheDocument()
  })
})
