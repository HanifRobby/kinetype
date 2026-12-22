import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { profileResponse, stubApi } from '../../test/stubApi'
import { SessionProvider } from '../session/SessionProvider'
import { AccountMenu } from './AccountMenu'

function renderMenu(entry = '/profile') {
  render(
    <MemoryRouter initialEntries={[entry]}>
      <SessionProvider>
        <Routes>
          <Route path="/" element={<h1>Landing</h1>} />
          <Route path="/profile" element={<MenuHost />} />
          <Route path="/lab" element={<MenuHost />} />
          <Route path="/settings" element={<MenuHost />} />
          <Route path="/enroll" element={<MenuHost />} />
        </Routes>
      </SessionProvider>
    </MemoryRouter>,
  )
}

function MenuHost() {
  return (
    <>
      <button type="button">Before</button>
      <AccountMenu />
      <button type="button">After</button>
    </>
  )
}

async function openMenu(entry = '/profile') {
  const user = userEvent.setup()
  renderMenu(entry)
  const trigger = await screen.findByRole('button', { name: 'Account menu for nadia' })

  await user.click(trigger)

  return { user, trigger }
}

describe('AccountMenu', () => {
  it('shows profile, lab, settings and sign out for a verified user and marks current page', async () => {
    stubApi('verified')
    await openMenu('/settings')

    const nav = screen.getByRole('navigation', { name: 'Account' })
    const links = within(nav).getAllByRole('link')

    expect(links.map((link) => link.textContent)).toEqual([
      'Your profile',
      'Verifier lab',
      'Settings',
    ])
    expect(links[0]).toHaveAttribute('href', '/profile')
    expect(links[1]).toHaveAttribute('href', '/lab')
    expect(links[2]).toHaveAttribute('href', '/settings')
    expect(links[2]).toHaveAttribute('aria-current', 'page')
    expect(links[0]).not.toHaveAttribute('aria-current')
    expect(within(nav).getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(screen.queryByRole('menuitemradio')).not.toBeInTheDocument()
    expect(screen.queryByText('Rebuild typing profile')).not.toBeInTheDocument()
  })

  it('shows only settings and sign out before the session is verified', async () => {
    stubApi('password_ok', { enrolled: false })
    await openMenu('/enroll')

    const nav = screen.getByRole('navigation', { name: 'Account' })
    const links = within(nav).getAllByRole('link')

    expect(links.map((link) => link.textContent)).toEqual(['Settings'])
    expect(links[0]).toHaveAttribute('href', '/settings')
    expect(within(nav).getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
    expect(within(nav).queryByRole('link', { name: 'Your profile' })).not.toBeInTheDocument()
    expect(within(nav).queryByRole('link', { name: 'Verifier lab' })).not.toBeInTheDocument()
  })

  it('links the trigger to the open nav with aria-controls only when open', async () => {
    stubApi('verified')
    const user = userEvent.setup()
    renderMenu()

    const trigger = await screen.findByRole('button', { name: 'Account menu for nadia' })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).not.toHaveAttribute('aria-controls')
    expect(trigger).not.toHaveAttribute('aria-haspopup')

    await user.click(trigger)

    const nav = screen.getByRole('navigation', { name: 'Account' })
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(trigger).toHaveAttribute('aria-controls', nav.id)
  })

  it('closes on Escape and returns focus to the trigger button', async () => {
    stubApi('verified')
    const { user, trigger } = await openMenu()

    await user.tab()
    expect(screen.getByRole('link', { name: 'Your profile' })).toHaveFocus()

    await user.keyboard('{Escape}')

    expect(screen.queryByRole('navigation', { name: 'Account' })).not.toBeInTheDocument()
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).toHaveFocus()
  })

  it('closes on outside click', async () => {
    stubApi('verified')
    const { user } = await openMenu()

    await user.click(document.body)

    expect(screen.queryByRole('navigation', { name: 'Account' })).not.toBeInTheDocument()
  })

  it('stays open when clicking the username inside the menu', async () => {
    stubApi('verified')
    const { user } = await openMenu()

    await user.click(screen.getByText('nadia'))

    expect(screen.getByRole('navigation', { name: 'Account' })).toBeInTheDocument()
  })

  it('closes when a link is clicked', async () => {
    stubApi('verified')
    const { user } = await openMenu('/profile')

    await user.click(screen.getByRole('link', { name: 'Settings' }))

    expect(screen.queryByRole('navigation', { name: 'Account' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Account menu for nadia' })).toBeInTheDocument()
  })

  it('follows normal Tab order and closes when tabbing out of the last entry or before the trigger', async () => {
    stubApi('verified')
    const { user } = await openMenu()

    await user.tab()
    expect(screen.getByRole('link', { name: 'Your profile' })).toHaveFocus()

    await user.tab()
    expect(screen.getByRole('link', { name: 'Verifier lab' })).toHaveFocus()

    await user.tab()
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveFocus()

    await user.tab()
    expect(screen.getByRole('button', { name: 'Sign out' })).toHaveFocus()

    await user.tab()
    expect(screen.queryByRole('navigation', { name: 'Account' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'After' })).toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'Account menu for nadia' }))
    await user.tab({ shift: true })

    expect(screen.queryByRole('navigation', { name: 'Account' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Before' })).toHaveFocus()
  })

  it('sign out calls logout and goes to landing', async () => {
    const fetchMock = stubApi('verified')
    const { user } = await openMenu()

    await user.click(screen.getByRole('button', { name: 'Sign out' }))

    expect(await screen.findByRole('heading', { name: 'Landing' })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/logout',
      expect.objectContaining({ method: 'POST' }),
    )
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
