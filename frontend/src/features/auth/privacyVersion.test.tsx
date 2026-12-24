import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import backendConsent from '../../../../backend/src/kinetype/modules/identity/consent.py?raw'
import { SessionProvider } from '../../shared/session/SessionProvider'
import { stubApi } from '../../test/stubApi'
import { PrivacyPage } from './PrivacyPage'
import { PRIVACY_VERSION } from './privacyVersion'

const fingerprintOfVersion: Record<string, string> = {
  '2026-12-25': '8e0c9e2accf7d4ee0b0830966427f52d268ae6e8609dd62785de8d1360120a1f',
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
