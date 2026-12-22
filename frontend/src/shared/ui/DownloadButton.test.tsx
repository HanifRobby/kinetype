import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { jsonResponse } from '../../test/stubApi'
import { DownloadButton } from './DownloadButton'

const savedNames: string[] = []

async function clickDownload(response: Promise<Response>) {
  const fetchMock = vi.fn(() => response)
  vi.stubGlobal('fetch', fetchMock)
  render(<DownloadButton path="/api/export.json">Download my data</DownloadButton>)
  await userEvent.setup().click(screen.getByRole('button', { name: 'Download my data' }))
  return fetchMock
}

function brokenResponse() {
  return new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"attempts":['))
        controller.error(new TypeError('network error'))
      },
    }),
  )
}

describe('DownloadButton', () => {
  beforeEach(() => {
    savedNames.length = 0
    URL.createObjectURL = vi.fn(() => 'blob:file')
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      savedNames.push(this.download)
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('saves the file with the name from the server', async () => {
    const fetchMock = await clickDownload(
      Promise.resolve(
        new Response('{}', {
          headers: {
            'Content-Disposition': 'attachment; filename="kinetype-data-2026-12-22.json"',
          },
        }),
      ),
    )

    expect(await screen.findByRole('button', { name: 'Download my data' })).toBeEnabled()
    expect(savedNames).toEqual(['kinetype-data-2026-12-22.json'])
    expect(fetchMock).toHaveBeenCalledWith('/api/export.json', expect.anything())
  })

  it('keeps the focus and starts only one download while the file is prepared', async () => {
    const fetchMock = await clickDownload(new Promise(() => {}))
    const button = screen.getByRole('button', { name: 'Preparing the download' })

    expect(button).toHaveAttribute('aria-disabled', 'true')
    expect(button).toBeEnabled()
    expect(button).toHaveFocus()

    await userEvent.keyboard('{Enter}')
    await userEvent.click(button)

    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('shows the answer of a busy server', async () => {
    const detail = 'Another replay or download is running. Try again soon.'
    await clickDownload(Promise.resolve(jsonResponse({ detail }, 429)))

    expect(await screen.findByRole('alert')).toHaveTextContent(detail)
    expect(savedNames).toEqual([])
  })

  it('saves nothing when the file breaks off', async () => {
    await clickDownload(Promise.resolve(brokenResponse()))

    expect(await screen.findByRole('alert')).toHaveTextContent('No file was saved.')
    expect(savedNames).toEqual([])
  })

  it('supports a secondary button look', () => {
    render(
      <DownloadButton path="/api/export.json" variant="button">
        Download data
      </DownloadButton>,
    )

    const button = screen.getByRole('button', { name: 'Download data' })
    expect(button.className).toMatch(/button/)
    expect(button.className).toMatch(/secondary/)
  })
})
