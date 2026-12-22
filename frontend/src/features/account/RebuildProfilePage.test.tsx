import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { AppRoutes } from '../../app/routes'
import { SessionProvider } from '../../shared/session/SessionProvider'
import { jsonResponse, stubApi } from '../../test/stubApi'

function renderPage(options: Parameters<typeof stubApi>[1] = {}, path = '/rebuild-profile') {
  const fetchMock = stubApi('verified', { isPublic: true, ...options })

  render(
    <MemoryRouter initialEntries={[path]}>
      <SessionProvider>
        <AppRoutes />
      </SessionProvider>
    </MemoryRouter>,
  )

  return fetchMock
}

const anyReset = expect.objectContaining({ method: 'DELETE' })

describe('RebuildProfilePage', () => {
  it('says that the checks are deleted for good and offers the JSON download first', async () => {
    renderPage()

    const download = await screen.findByRole('button', { name: 'Download my data (JSON)' })
    const confirm = screen.getByRole('button', { name: 'Delete and rebuild' })

    expect(screen.getByText(/check history.*cannot be undone/)).toBeInTheDocument()
    expect(screen.getByText(/backups for up to 8 days/)).toBeInTheDocument()
    expect(download.compareDocumentPosition(confirm)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(screen.getByRole('link', { name: 'Keep my profile' })).toHaveAttribute(
      'href',
      '/settings',
    )
    expect(screen.getByRole('link', { name: 'change it first' })).toHaveAttribute(
      'href',
      '/change-password',
    )
  })

  it('shows local rebuild copy without backup note and deletes nothing before confirmation', async () => {
    const fetchMock = renderPage({ isPublic: false })

    expect(
      await screen.findByText(
        'This deletes your typing samples and learned checks. Your other checks stay. Then you type five new sentences.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText(/backups/)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Keep my profile' })).toHaveAttribute(
      'href',
      '/settings',
    )
    expect(fetchMock).not.toHaveBeenCalledWith('/api/enroll', anyReset)

    await userEvent.click(screen.getByRole('button', { name: 'Delete and rebuild' }))

    expect(
      await screen.findByRole('heading', { name: 'Build your typing profile' }),
    ).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('/api/enroll', anyReset)
  })

  it('says when the server is busy with another download', async () => {
    const detail = 'Another replay or download is running. Try again soon.'
    const fetchMock = renderPage({ exportResponse: jsonResponse({ detail }, 429) })

    await userEvent.click(await screen.findByRole('button', { name: 'Download my data (JSON)' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(detail)
    expect(fetchMock).toHaveBeenCalledWith('/api/export.json', expect.anything())
  })

  it('resets the profile only after the confirmation', async () => {
    const fetchMock = renderPage()
    const confirm = await screen.findByRole('button', { name: 'Delete and rebuild' })
    expect(fetchMock).not.toHaveBeenCalledWith('/api/enroll', anyReset)

    await userEvent.click(confirm)

    expect(
      await screen.findByRole('heading', { name: 'Build your typing profile' }),
    ).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('/api/enroll', anyReset)
  })

  it('disables the button while the rebuild is pending', async () => {
    let finishDelete: (response: Response) => void = () => undefined
    renderPage({
      isPublic: false,
      deleteResponse: new Promise((resolve) => {
        finishDelete = resolve
      }),
    })

    const confirm = await screen.findByRole('button', { name: 'Delete and rebuild' })
    await userEvent.click(confirm)

    expect(confirm).toBeDisabled()

    finishDelete(new Response(null, { status: 204 }))

    expect(
      await screen.findByRole('heading', { name: 'Build your typing profile' }),
    ).toBeInTheDocument()
  })

  it('shows an alert when the reset fails', async () => {
    renderPage({ deleteResponse: Promise.resolve(jsonResponse({ detail: 'boom' }, 500)) })

    await userEvent.click(await screen.findByRole('button', { name: 'Delete and rebuild' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong')
    expect(screen.getByRole('button', { name: 'Delete and rebuild' })).toBeEnabled()
  })

  it('opens from settings without a reset in local mode', async () => {
    const fetchMock = renderPage({ isPublic: false }, '/settings')

    await userEvent.click(await screen.findByRole('link', { name: 'Rebuild profile' }))

    expect(
      await screen.findByRole('heading', { name: 'Rebuild your typing profile' }),
    ).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalledWith('/api/enroll', anyReset)
  })
})
