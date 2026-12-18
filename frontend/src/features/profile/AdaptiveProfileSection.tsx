import { useState } from 'react'
import { Link } from 'react-router'
import {
  fetchAdaptiveState,
  resetToEnrollment,
  updateLearningSetting,
} from '../../shared/api/adaptiveApi'
import type { AdaptiveProfileState } from '../../shared/api/types'
import { useLoad } from '../../shared/api/useLoad'
import { formatDateTime } from '../../shared/format/formatDate'
import { Alert } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { LoadError } from '../../shared/ui/LoadError'
import { genericErrorMessage } from '../../shared/ui/messages'
import { Spinner } from '../../shared/ui/Spinner'
import styles from './AdaptiveProfileSection.module.css'

type AdaptiveProfileSectionProps = {
  onProfileChange: (state: AdaptiveProfileState) => void
}

export function AdaptiveProfileSection({ onProfileChange }: AdaptiveProfileSectionProps) {
  const { data: loadedState, failed, retry } = useLoad(fetchAdaptiveState)
  const [updatedState, setUpdatedState] = useState<AdaptiveProfileState | null>(null)
  const [settingPending, setSettingPending] = useState(false)
  const [resetPending, setResetPending] = useState(false)
  const [actionFailed, setActionFailed] = useState(false)

  const state = updatedState ?? loadedState

  async function toggleLearning(enabled: boolean) {
    setSettingPending(true)
    setActionFailed(false)
    try {
      const next = await updateLearningSetting(enabled)
      setUpdatedState(next)
      onProfileChange(next)
    } catch {
      setActionFailed(true)
    } finally {
      setSettingPending(false)
    }
  }

  async function handleReset() {
    setResetPending(true)
    setActionFailed(false)
    try {
      const next = await resetToEnrollment()
      setUpdatedState(next)
      onProfileChange(next)
    } catch {
      setActionFailed(true)
    } finally {
      setResetPending(false)
    }
  }

  return (
    <section className={styles.section} aria-labelledby="adaptive-heading">
      <h2 id="adaptive-heading" className={styles.heading}>
        Adaptive profile
      </h2>

      {failed && <LoadError message="Adaptive profile settings could not load." onRetry={retry} />}
      {!failed && !state && <Spinner label="Loading adaptive profile" />}

      {state && (
        <>
          <div className={styles.controls}>
            <div className={styles.setting}>
              <label className={styles.toggle}>
                <input
                  type="checkbox"
                  checked={state.learn_from_verified}
                  disabled={settingPending || resetPending}
                  onChange={(event) => void toggleLearning(event.target.checked)}
                />
                <span className={styles.toggleLabel}>Learn from verified checks</span>
              </label>
              <p className={styles.explanation}>
                When on, each verified check adds its timings to your profile (keeping the most
                recent {state.window_size} samples) and updates your threshold; if someone else is
                mistakenly verified, their typing can poison your profile.
              </p>
              <p className={styles.windowNote}>
                Active window: {state.enrollment_count} enrollment and {state.learned_count} learned
                ({state.active_count} of {state.window_size} used).
              </p>
            </div>

            <Button
              variant="secondary"
              disabled={state.learned_count === 0 || settingPending}
              busy={resetPending}
              onClick={() => void handleReset()}
            >
              Reset to enrollment only
            </Button>
          </div>

          {actionFailed && <Alert>{genericErrorMessage}</Alert>}

          <div className={styles.history}>
            <h3 className={styles.subheading}>Profile changes</h3>
            {state.changes.length === 0 ? (
              <p className={styles.empty}>No learned checks yet.</p>
            ) : (
              <table className={styles.table} aria-label="Profile changes">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Check</th>
                    <th>Threshold</th>
                  </tr>
                </thead>
                <tbody>
                  {state.changes.map((change) => (
                    <tr key={change.id}>
                      <td className={styles.date}>{formatDateTime(change.created_at)}</td>
                      <td>
                        <Link to={`/inspect/attempt/${change.attempt_id}`}>
                          Check #{change.attempt_id}
                        </Link>
                        {change.sentence && (
                          <span className={styles.sentence}> {change.sentence}</span>
                        )}
                      </td>
                      <td className={styles.threshold}>
                        {change.threshold_before.toFixed(2)} → {change.threshold_after.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </section>
  )
}
