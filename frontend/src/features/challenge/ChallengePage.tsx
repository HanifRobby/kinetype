import { startTransition, useCallback, useEffect, useEffectEvent, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { ApiError } from '../../shared/api/client'
import type { ChallengeOutcome } from '../../shared/api/types'
import { useSession } from '../../shared/session/useSession'
import { SentenceDisplay } from '../../shared/typing/SentenceDisplay'
import { TypingStage } from '../../shared/typing/TypingStage'
import { AttemptPips } from '../../shared/ui/AttemptPips'
import { Button } from '../../shared/ui/Button'
import { Alert } from '../../shared/ui/Alert'
import { LoadError } from '../../shared/ui/LoadError'
import { genericErrorMessage } from '../../shared/ui/messages'
import { PageHeading } from '../../shared/ui/PageHeading'
import { PageShell } from '../../shared/ui/PageShell'
import { Spinner } from '../../shared/ui/Spinner'
import { fetchChallenge, submitChallenge } from './challengeApi'
import styles from './ChallengePage.module.css'
import type { ResultState } from './resultState'
import { HiddenRhythmNote, TypoRules } from './TypingNotes'
import { useTypingCheck } from './useTypingCheck'
import { waitText } from './waitText'

const totalAttempts = 3
const tooManyTypos =
  'Too many typos to compare your rhythm. Start this sentence again. This does not count as an attempt.'
const notEnoughData = 'Type a little more naturally and try again. This counts as an attempt.'

export function ChallengePage() {
  const { verified: practice, refresh, forget } = useSession()
  const navigate = useNavigate()

  const goToEnrollment = useCallback(
    (error: unknown) => {
      if (!(error instanceof ApiError && error.status === 409)) {
        return false
      }

      navigate('/enroll')
      return true
    },
    [navigate],
  )

  const check = useTypingCheck(fetchChallenge, goToEnrollment)
  const {
    sentence: challenge,
    loadFailed,
    busy,
    alertMessage,
    typoLimitHit,
    inputRef,
    inputProps,
    typedText,
    isComplete,
    typos,
    retryLoad,
  } = check

  const showSentenceAfterWait = useEffectEvent(retryLoad)

  useEffect(() => {
    if (!challenge?.wait_seconds) {
      return
    }

    const timer = setTimeout(showSentenceAfterWait, challenge.wait_seconds * 1000)
    return () => clearTimeout(timer)
  }, [challenge])

  async function handleOutcome(outcome: ChallengeOutcome) {
    if (outcome.status === 'locked_out') {
      const message = `Too many attempts. Sign in again in ${waitText(outcome.wait_seconds)}.`
      startTransition(() => {
        forget()
        navigate('/sign-in', { state: { message } })
      })
      return
    }

    const checked = outcome.status === 'verified' || outcome.status === 'rejected'
    if (checked && outcome.attempt_id !== null) {
      if (outcome.status === 'verified') {
        await refresh()
      }

      const state: ResultState = { result: outcome.result, attemptsLeft: outcome.attempts_left }
      navigate(`/result/${outcome.attempt_id}`, { state })
      return
    }

    if (outcome.status === 'too_many_typos') {
      check.rejectTypos(tooManyTypos)
      return
    }

    if (outcome.status === 'not_enough_data') {
      await check.loadNewSentence(notEnoughData)
      return
    }

    check.showAlert(genericErrorMessage)
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void check.submit(async (submission) => handleOutcome(await submitChallenge(submission)))
  }

  const paused = Boolean(challenge?.wait_seconds)
  const pausedMessage =
    challenge && paused
      ? `Checks are paused for this account. Try again in ${waitText(challenge.wait_seconds)}.`
      : undefined
  const alert = alertMessage ?? pausedMessage

  return (
    <PageShell headerMode={practice ? 'app' : 'pending'} grid>
      <PageHeading
        eyebrow={practice ? undefined : 'Password accepted. Step 2 of 2'}
        title="Confirm it's you"
        intro="Type the sentence below the way you normally type. It is new each time, so there is nothing to memorise."
      />

      {!challenge && !loadFailed && <Spinner label="Loading sentence" />}

      {loadFailed && <LoadError message="Could not load the sentence." onRetry={retryLoad} />}

      {challenge && (
        <form className={styles.form} onSubmit={handleSubmit}>
          <TypingStage
            inputRef={inputRef}
            inputProps={inputProps}
            readOnly={busy}
            error={typoLimitHit}
            actions={
              <>
                <div className={styles.attempts}>
                  {!paused && (
                    <>
                      <AttemptPips
                        total={totalAttempts}
                        used={totalAttempts - challenge.attempts_left}
                      />
                      <span className={styles.hint}>
                        After {totalAttempts} attempts, you'll go back to sign in.
                      </span>
                    </>
                  )}
                </div>

                <div className={styles.verify}>
                  {!isComplete && !paused && (
                    <span className={styles.hint}>Finish the sentence to verify</span>
                  )}
                  <Button type="submit" disabled={!isComplete || paused} busy={busy}>
                    {busy ? 'Verifying' : 'Verify'}
                  </Button>
                </div>
              </>
            }
          >
            <SentenceDisplay sentence={challenge.text} typedText={typedText} />

            {alert && <Alert>{alert}</Alert>}

            <HiddenRhythmNote>
              Your rhythm stays hidden while you type, so watching it doesn't change it. You'll see
              it after you verify.
            </HiddenRhythmNote>

            <TypoRules typos={typos} maxTypos={challenge.max_typos} />
          </TypingStage>
        </form>
      )}

      {!practice && (
        <p className={styles.hint}>
          Can't pass this check? You can still remove your data:{' '}
          <Link to="/delete-account">Delete my account</Link>
        </p>
      )}
    </PageShell>
  )
}
