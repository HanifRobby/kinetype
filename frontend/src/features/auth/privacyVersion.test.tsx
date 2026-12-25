import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import backendConsent from '../../../../backend/src/kinetype/modules/identity/consent.py?raw'
import { SessionProvider } from '../../shared/session/SessionProvider'
import { stubApi } from '../../test/stubApi'
import { PrivacyPage } from './PrivacyPage'
import { PRIVACY_VERSION } from './privacyVersion'

const fingerprintOfVersion: Record<string, string> = {
  '2026-12-26': 'e7c2ecd31665fc1de56ba07faade6a4162136fa1879ae2dc11d9c5797a61d8c1',
}

async function fingerprint(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

describe('privacy text version', () => {
  it('changes when the privacy text changes', async () => {
    stubApi('anonymous', { isPublic: true })
    render(
      <MemoryRouter>
        <SessionProvider>
          <PrivacyPage />
        </SessionProvider>
      </MemoryRouter>,
    )
    await screen.findByText(/logs the IP address/)

    const text = screen.getByRole('main').textContent ?? ''

    expect(await fingerprint(text), 'set a new version for the new text').toBe(
      fingerprintOfVersion[PRIVACY_VERSION],
    )
  })

  it('is the version that the server accepts', () => {
    expect(backendConsent).toContain(`CONSENT_VERSION = "${PRIVACY_VERSION}"`)
  })
})
