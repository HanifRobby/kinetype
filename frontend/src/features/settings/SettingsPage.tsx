import { useId, useState } from 'react'
import { Link, useLocation } from 'react-router'
import {
  fetchAdaptiveState,
  resetToEnrollment,
  updateLearningSetting,
} from '../../shared/api/adaptiveApi'
import type { AdaptiveProfileState } from '../../shared/api/types'
import { useLoad } from '../../shared/api/useLoad'
import { useSession } from '../../shared/session/useSession'
import { Alert } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { ButtonLink } from '../../shared/ui/ButtonLink'
import { DownloadButton } from '../../shared/ui/DownloadButton'
import { LoadError } from '../../shared/ui/LoadError'
import { genericErrorMessage } from '../../shared/ui/messages'
import { PageShell } from '../../shared/ui/PageShell'
import { Spinner } from '../../shared/ui/Spinner'
import { ThemeSelect } from '../../shared/ui/ThemeSelect'
import styles from './SettingsPage.module.css'

export function SettingsPage() {
  const { session, verified, pending } = useSession()
  const location = useLocation()
  const notice = (location.state as { notice?: string } | null)?.notice
  const themeId = useId()
  const learnId = useId()

  const {
    data: loadedAdaptive,
    failed: adaptiveFailed,
    retry,
  } = useLoad(fetchAdaptiveState, verified)
  const [updatedAdaptive, setUpdatedAdaptive] = useState<AdaptiveProfileState | null>(null)
  const [settingPending, setSettingPending] = useState(false)
  const [resetPending, setResetPending] = useState(false)
  const [actionFailed, setActionFailed] = useState(false)

  const adaptive = updatedAdaptive ?? loadedAdaptive

  async function toggleLearning(enabled: boolean) {
    setSettingPending(true)
    setActionFailed(false)

    try {
      setUpdatedAdaptive(await updateLearningSetting(enabled))
    } catch {
      setActionFailed(true)
    } finally {
      setSettingPending(false)
    }
  }

  async function removeLearnedChecks() {
    setResetPending(true)
    setActionFailed(false)

    try {
      setUpdatedAdaptive(await resetToEnrollment())
    } catch {
      setActionFailed(true)
    } finally {
      setResetPending(false)
    }
  }

  const rebuildDescription = session.public
    ? 'Type five new sentences. This deletes your samples and all your checks.'
    : 'Type five new sentences. This deletes your samples and learned checks.'

  return (
    <PageShell headerMode={pending && session.enrolled ? 'pending' : 'app'}>
      <h1>Settings</h1>

      {notice && (
        <p role="status" className={styles.notice}>
          {notice}
        </p>
      )}

      <div className={styles.groups}>
        <section className={styles.group} aria-labelledby="settings-appearance">
          <h2 id="settings-appearance" className={styles.groupTitle}>
            Appearance
          </h2>

          <div className={styles.rows}>
            <div className={styles.row}>
              <div className={styles.rowText}>
                <label htmlFor={themeId} className={styles.rowTitle}>
                  Theme
                </label>
                <p className={styles.rowDescription}>Saved in this browser.</p>
              </div>
              <ThemeSelect id={themeId} className={styles.select} />
            </div>
          </div>
        </section>

        {verified && (
          <section className={styles.group} aria-labelledby="settings-profile">
            <h2 id="settings-profile" className={styles.groupTitle}>
              Typing profile
            </h2>

            <div className={styles.rows}>
              {adaptiveFailed && (
                <LoadError message="Typing profile settings could not load." onRetry={retry} />
              )}

              {!adaptiveFailed && !adaptive && <Spinner label="Loading typing profile" />}

              {adaptive && (
                <>
                  <div className={`${styles.row} ${styles.keepRow}`}>
                    <div className={styles.rowText}>
                      <label htmlFor={learnId} className={styles.rowTitle}>
                        Learn from verified checks
                      </label>
                      <p className={styles.rowDescription}>
                        Your profile follows your latest {adaptive.window_size} samples. If someone
                        else is verified by mistake, their typing changes it too.
                      </p>
                    </div>
                    <input
                      id={learnId}
                      type="checkbox"
                      className={styles.checkbox}
                      checked={adaptive.learn_from_verified}
                      disabled={settingPending || resetPending}
                      onChange={(event) => void toggleLearning(event.target.checked)}
                    />
                  </div>

                  {adaptive.learned_count > 0 && (
                    <div className={styles.row}>
                      <div className={styles.rowText}>
                        <strong className={styles.rowTitle}>Learned checks</strong>
                        <p className={styles.rowDescription}>
                          {adaptive.learned_count} of your samples come from checks.
                        </p>
                      </div>
                      <Button
                        variant="secondary"
                        className={styles.control}
                        disabled={settingPending}
                        busy={resetPending}
                        onClick={() => void removeLearnedChecks()}
                      >
                        Remove learned checks
                      </Button>
                    </div>
                  )}
                </>
              )}

              {actionFailed && <Alert>{genericErrorMessage}</Alert>}

              <div className={styles.row}>
                <div className={styles.rowText}>
                  <strong className={styles.rowTitle}>Rebuild your profile</strong>
                  <p className={styles.rowDescription}>{rebuildDescription}</p>
                </div>
                <ButtonLink to="/rebuild-profile" variant="secondary" className={styles.control}>
                  Rebuild profile
                </ButtonLink>
              </div>
            </div>
          </section>
        )}

        <section className={styles.group} aria-labelledby="settings-data">
          <h2 id="settings-data" className={styles.groupTitle}>
            Your data
          </h2>

          <div className={styles.rows}>
            {verified && (
              <>
                <div className={`${styles.row} ${styles.downloadRow}`}>
                  <div className={styles.rowText}>
                    <strong className={styles.rowTitle}>Everything</strong>
                    <p className={styles.rowDescription}>
                      Samples, key timings, checks and tags, as JSON.
                    </p>
                  </div>
                  <DownloadButton path="/api/export.json" variant="button">
                    Download data
                  </DownloadButton>
                </div>

                <div className={`${styles.row} ${styles.downloadRow}`}>
                  <div className={styles.rowText}>
                    <strong className={styles.rowTitle}>Check summary</strong>
                    <p className={styles.rowDescription}>One line for each check, as CSV.</p>
                  </div>
                  <DownloadButton path="/api/export.csv" variant="button">
                    Download summary
                  </DownloadButton>
                </div>
              </>
            )}

            <p className={styles.privacyLink}>
              <Link to="/privacy">How your data is used</Link>
            </p>
          </div>
        </section>

        <section className={styles.group} aria-labelledby="settings-account">
          <h2 id="settings-account" className={styles.groupTitle}>
            Account
          </h2>

          <div className={styles.rows}>
            {verified && (
              <div className={styles.row}>
                <div className={styles.rowText}>
                  <strong className={styles.rowTitle}>Password</strong>
                  <p className={styles.rowDescription}>
                    A change signs you out on your other devices.
                  </p>
                </div>
                <ButtonLink to="/change-password" variant="secondary" className={styles.control}>
                  Change password
                </ButtonLink>
              </div>
            )}

            <div className={styles.row}>
              <div className={styles.rowText}>
                <strong className={styles.rowTitle}>Delete account</strong>
                <p className={styles.rowDescription}>
                  Deletes your account and all your typing data. It cannot be undone.
                </p>
              </div>
              <ButtonLink
                to="/delete-account"
                state={{ from: '/settings' }}
                variant="danger"
                className={styles.control}
              >
                Delete account
              </ButtonLink>
            </div>
          </div>
        </section>
      </div>
    </PageShell>
  )
}
