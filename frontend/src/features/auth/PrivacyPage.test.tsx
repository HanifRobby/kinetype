import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../../app/routes'
import { SessionProvider } from '../../shared/session/SessionProvider'
import { jsonResponse, stubApi } from '../../test/stubApi'

function renderPrivacy(isPublic: boolean) {
  stubApi('anonymous', { isPublic })

  render(
    <MemoryRouter initialEntries={['/privacy']}>
      <SessionProvider>
        <AppRoutes />
      </SessionProvider>
    </MemoryRouter>,
  )
}

describe('PrivacyPage', () => {
  it('opens without sign-in and shows the four data sections as in local mode', async () => {
    renderPrivacy(false)

    expect(
      await screen.findByRole('heading', { name: 'How your data is used' }),
    ).toBeInTheDocument()

    const list = screen.getByRole('list')
    expect(within(list).getAllByRole('listitem')).toHaveLength(6)
    expect(screen.getByText('Your username and a hash of your password')).toBeInTheDocument()
    expect(
      screen.getByText('The time you agreed to this text, and its version'),
    ).toBeInTheDocument()
    expect(screen.getByText(/not used for research and not shared/)).toBeInTheDocument()
    expect(
      screen.getByText(
        'A second, trained method also scores your checks, to measure how often it is wrong. For this, practice sentences and checks of different people on this server are compared with each other. It does not decide whether you pass.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('The person who runs this server.')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Open Settings and choose "Delete account". If you cannot pass the typing check, use the link below the check. You only need your password.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText(/logs the IP address/)).not.toBeInTheDocument()
    expect(screen.queryByText(/backups for up to 8 days/)).not.toBeInTheDocument()
  })

  it('shows the server log and backup notes in public mode', async () => {
    renderPrivacy(true)

    expect(await screen.findByText(/logs the IP address/)).toBeInTheDocument()
    expect(screen.getByText(/backups for up to 8 days/)).toBeInTheDocument()
  })

  it('shows the server log and backup notes when the session fails to load', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ detail: 'Server error' }, 500)),
    )

    render(
      <MemoryRouter initialEntries={['/privacy']}>
        <SessionProvider>
          <AppRoutes />
        </SessionProvider>
      </MemoryRouter>,
    )

    expect(await screen.findByText(/logs the IP address/)).toBeInTheDocument()
    expect(screen.getByText(/backups for up to 8 days/)).toBeInTheDocument()
  })
})
