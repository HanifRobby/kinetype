import { useId } from 'react'
import { Link, useLocation } from 'react-router'
import { useSession } from '../../shared/session/useSession'
import { ButtonLink } from '../../shared/ui/ButtonLink'
import { DownloadButton } from '../../shared/ui/DownloadButton'
import { PageShell } from '../../shared/ui/PageShell'
import { ThemeSelect } from '../../shared/ui/ThemeSelect'
import { SettingsGroup } from './SettingsGroup'
import styles from './SettingsPage.module.css'
import { SettingsRow } from './SettingsRow'
import { TypingProfileSettings } from './TypingProfileSettings'

export function SettingsPage() {
  const { session, verified, pending } = useSession()
  const location = useLocation()
  const notice = (location.state as { notice?: string } | null)?.notice
  const themeId = useId()

  return (
    <PageShell headerMode={pending && session.enrolled ? 'pending' : 'app'}>
      <h1>Settings</h1>

      {notice && (
        <p role="status" className={styles.notice}>
          {notice}
        </p>
      )}

      <div className={styles.groups}>
        <SettingsGroup title="Appearance">
          <SettingsRow
            title="Theme"
            description="Saved in this browser."
            htmlFor={themeId}
            control={<ThemeSelect id={themeId} />}
          />
        </SettingsGroup>

        {verified && <TypingProfileSettings isPublic={session.public} />}

        <SettingsGroup title="Your data">
          {verified && (
            <>
              <SettingsRow
                title="Everything"
                description="Samples, key timings, checks and tags, as JSON."
                control={
                  <DownloadButton path="/api/export.json" variant="button">
                    Download data
                  </DownloadButton>
                }
              />

              <SettingsRow
                title="Check summary"
                description="One line for each check, as CSV."
                control={
                  <DownloadButton path="/api/export.csv" variant="button">
                    Download summary
                  </DownloadButton>
                }
              />
            </>
          )}

          <p className={styles.privacyLink}>
            <Link to="/privacy">How your data is used</Link>
          </p>
        </SettingsGroup>

        <SettingsGroup title="Account">
          {verified && (
            <SettingsRow
              title="Password"
              description="A change signs you out on your other devices."
              control={
                <ButtonLink to="/change-password" variant="secondary">
                  Change password
                </ButtonLink>
              }
            />
          )}

          <SettingsRow
            title="Delete account"
            description="Deletes your account and all your typing data. It cannot be undone."
            control={
              <ButtonLink
                to="/delete-account"
                state={{ from: '/settings' }}
                variant="dangerOutline"
              >
                Delete account
              </ButtonLink>
            }
          />
        </SettingsGroup>
      </div>
    </PageShell>
  )
}
