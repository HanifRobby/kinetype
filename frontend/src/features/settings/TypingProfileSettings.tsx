import { useId, useLayoutEffect, useRef, useState } from 'react'
import {
  fetchAdaptiveState,
  resetToEnrollment,
  updateLearningSetting,
} from '../../shared/api/adaptiveApi'
import type { AdaptiveProfileState } from '../../shared/api/types'
import { useLoad } from '../../shared/api/useLoad'
import { Alert } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { ButtonLink } from '../../shared/ui/ButtonLink'
import { LoadError } from '../../shared/ui/LoadError'
import { genericErrorMessage } from '../../shared/ui/messages'
import { Spinner } from '../../shared/ui/Spinner'
import { SettingsGroup } from './SettingsGroup'
import styles from './SettingsPage.module.css'
import { SettingsRow } from './SettingsRow'

type TypingProfileSettingsProps = {
  isPublic: boolean
}

export function TypingProfileSettings({ isPublic }: TypingProfileSettingsProps) {
  const learnId = useId()
  const learnCheckboxRef = useRef<HTMLInputElement>(null)
  const shouldFocusLearnRef = useRef(false)

  const { data: loadedAdaptive, failed, retry } = useLoad(fetchAdaptiveState)
  const [updatedAdaptive, setUpdatedAdaptive] = useState<AdaptiveProfileState | null>(null)
  const [settingPending, setSettingPending] = useState(false)
  const [resetPending, setResetPending] = useState(false)
  const [actionFailed, setActionFailed] = useState(false)

  const adaptive = updatedAdaptive ?? loadedAdaptive

  useLayoutEffect(() => {
    if (shouldFocusLearnRef.current && !resetPending) {
      shouldFocusLearnRef.current = false
      learnCheckboxRef.current?.focus()
    }
  }, [resetPending])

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
      const next = await resetToEnrollment()
      setUpdatedAdaptive(next)
      if (next.learned_count === 0) {
        shouldFocusLearnRef.current = true
      }
    } catch {
      setActionFailed(true)
    } finally {
      setResetPending(false)
    }
  }

  const rebuildDescription = isPublic
    ? 'Type five new sentences. This deletes your samples and all your checks.'
    : 'Type five new sentences. This deletes your samples and learned checks.'

  const learnedDescription =
    adaptive?.learned_count === 1
      ? '1 of your samples comes from a check.'
      : `${adaptive?.learned_count ?? 0} of your samples come from checks.`

  return (
    <SettingsGroup title="Typing profile">
      {failed && <LoadError message="Typing profile settings could not load." onRetry={retry} />}

      {!failed && !adaptive && <Spinner label="Loading typing profile" />}

      {adaptive && (
        <>
          <SettingsRow
            title="Learn from verified checks"
            description={`Your profile keeps your first sentences and your latest ${adaptive.window_size - adaptive.enrollment_count} checks. If someone else is verified by mistake, their typing changes it too.`}
            htmlFor={learnId}
            keepInline
            control={
              <input
                ref={learnCheckboxRef}
                id={learnId}
                type="checkbox"
                className={styles.checkbox}
                checked={adaptive.learn_from_verified}
                disabled={settingPending || resetPending}
                onChange={(event) => void toggleLearning(event.target.checked)}
              />
            }
          />

          {adaptive.learned_count > 0 && (
            <SettingsRow
              title="Learned checks"
              description={learnedDescription}
              control={
                <Button
                  variant="secondary"
                  disabled={settingPending}
                  busy={resetPending}
                  onClick={() => void removeLearnedChecks()}
                >
                  Remove learned checks
                </Button>
              }
            />
          )}
        </>
      )}

      {actionFailed && <Alert>{genericErrorMessage}</Alert>}

      <SettingsRow
        title="Rebuild your profile"
        description={rebuildDescription}
        control={
          <ButtonLink to="/rebuild-profile" variant="secondary">
            Rebuild profile
          </ButtonLink>
        }
      />
    </SettingsGroup>
  )
}
