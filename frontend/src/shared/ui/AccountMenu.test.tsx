import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { SessionProvider } from '../session/SessionProvider'
import { AccountMenu } from './AccountMenu'

function stubResponses(...responses: Response[]) {
  const fetchMock = vi.fn()
  for (const response of responses) {
    fetchMock.mockResolvedValueOnce(response)
  }
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function sessionResponse(stage: string) {
  return new Response(JSON.stringify({ stage, username: 'nadia', enrolled: true }))
}

function renderMenu() {
  render(
    <MemoryRouter initialEntries={['/profile']}>
      <SessionProvider>
        <Routes>
          <Route path="/" element={<h1>Landing</h1>} />
          <Route path="/enroll" element={<h1>Enroll</h1>} />
          <Route path="/profile" element={<AccountMenu />} />
        </Routes>
      </SessionProvider>
    </MemoryRouter>,
  )
}

describe('AccountMenu', () => {
  it('account menu opens with Enter and closes with Escape', async () => {
    stubResponses(sessionResponse('verified'))
    const user = userEvent.setup()
    renderMenu()
    const trigger = await screen.findByRole('button', { name: 'Account menu for nadia' })

    trigger.focus()
    await user.keyboard('{Enter}')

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

  it('opens from the closed trigger with ArrowDown and ArrowUp', async () => {
    stubResponses(sessionResponse('verified'))
    const user = userEvent.setup()
    renderMenu()
    const trigger = await screen.findByRole('button', { name: 'Account menu for nadia' })

    trigger.focus()
    await user.keyboard('{ArrowDown}')

    expect(screen.getByRole('menuitem', { name: 'Your profile' })).toHaveFocus()

    await user.keyboard('{Escape}')
    await user.keyboard('{ArrowUp}')

    expect(screen.getByRole('menuitem', { name: 'Sign out' })).toHaveFocus()
  })

  it('closes on outside click and shows settings as disabled', async () => {
    stubResponses(sessionResponse('verified'))
    const user = userEvent.setup()
    renderMenu()

    await user.click(await screen.findByRole('button', { name: 'Account menu for nadia' }))

    expect(screen.getByRole('menuitem', { name: /Settings/ })).toBeDisabled()
    expect(screen.getByText('Soon')).toBeInTheDocument()

    await user.click(document.body)

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('hides your profile and rebuild typing profile before the session is verified', async () => {
    stubResponses(sessionResponse('password_ok'))
    const user = userEvent.setup()
    renderMenu()

    await user.click(await screen.findByRole('button', { name: 'Account menu for nadia' }))

    expect(screen.queryByRole('menuitem', { name: 'Your profile' })).not.toBeInTheDocument()
    expect(
      screen.queryByRole('menuitem', { name: 'Rebuild typing profile' }),
    ).not.toBeInTheDocument()
  })

  it('rebuild deletes the profile, refreshes the session and goes to enroll', async () => {
    const fetchMock = stubResponses(
      sessionResponse('verified'),
      new Response(null, { status: 204 }),
      sessionResponse('password_ok'),
    )
    const user = userEvent.setup()
    renderMenu()

    await user.click(await screen.findByRole('button', { name: 'Account menu for nadia' }))
    await user.click(screen.getByRole('menuitem', { name: 'Rebuild typing profile' }))

    expect(await screen.findByRole('heading', { name: 'Enroll' })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      '/api/enroll',
      expect.objectContaining({ method: 'DELETE' }),
    )
    expect(fetchMock).toHaveBeenNthCalledWith(3, '/api/session', expect.anything())
  })

  it('sign out calls logout and goes to landing', async () => {
    const fetchMock = stubResponses(
      sessionResponse('verified'),
      new Response(null, { status: 204 }),
    )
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
})
