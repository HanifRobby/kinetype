import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { ApiError } from '../../shared/api/client'
import type { ChallengeOutcome, ChallengeSentence } from '../../shared/api/types'
import { useSession } from '../../shared/session/useSession'
import { countTypos } from '../../shared/typing/countTypos'
import { SentenceDisplay } from '../../shared/typing/SentenceDisplay'
import { TypingStage } from '../../shared/typing/TypingStage'
import { useKeystrokeCapture } from '../../shared/typing/useKeystrokeCapture'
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

const totalAttempts = 3
const tooManyTypos =
  'Too many typos to compare your rhythm. Start this sentence again. This does not count as an attempt.'
const notEnoughData = 'Type a little more naturally and try again'
const lockedOutMessage = 'Too many attempts. Sign in again.'

export function ChallengePage() {
  const { verified: practice, refresh } = useSession()
  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement>(null)

  const [challenge, setChallenge] = useState<ChallengeSentence | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [alertMessage, setAlertMessage] = useState<string>()
  const [typoLimitHit, setTypoLimitHit] = useState(false)

  const sentence = challenge?.text ?? ''
  const { typedText, events, isComplete, inputProps, reset } = useKeystrokeCapture(sentence)

  const loadChallenge = useCallback(
    () =>
      fetchChallenge().then(
        (nextChallenge) => {
          setChallenge(nextChallenge)
          return true
        },
        (error: unknown) => {
          if (error instanceof ApiError && error.status === 409) {
            navigate('/enroll')
          } else {
            setChallenge(null)
            setLoadFailed(true)
          }

          return false
        },
      ),
    [navigate],
  )

  useEffect(() => {
    void loadChallenge()
  }, [loadChallenge])

  useEffect(() => {
    inputRef.current?.focus()
  }, [challenge])

  function retryLoad() {
    setLoadFailed(false)
    reset()
    void loadChallenge()
  }

  function restart(message: string) {
    setAlertMessage(message)
    reset()
    inputRef.current?.focus()
  }

  async function handleOutcome(outcome: ChallengeOutcome) {
    if (outcome.status === 'locked_out') {
      await refresh()
      navigate('/sign-in', { state: { message: lockedOutMessage } })
      return
    }

    if (outcome.result && (outcome.status === 'verified' || outcome.status === 'rejected')) {
      if (outcome.status === 'verified') {
        await refresh()
      }

      const state: ResultState = { result: outcome.result, attemptsLeft: outcome.attempts_left }
      navigate(`/result/${outcome.result.id}`, { state })
      return
    }

    if (outcome.status === 'too_many_typos') {
      setTypoLimitHit(true)
      restart(tooManyTypos)
      return
    }

    if (outcome.status === 'not_enough_data') {
      if (await loadChallenge()) {
        restart(notEnoughData)
      }
      return
    }

    setAlertMessage(genericErrorMessage)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!challenge || !isComplete || busy) {
      return
    }

    setBusy(true)
    setAlertMessage(undefined)
    setTypoLimitHit(false)

    try {
      await handleOutcome(
        await submitChallenge({
          sentence_id: challenge.sentence_id,
          typed_text: typedText,
          events,
        }),
      )
    } catch (error) {
      if (error instanceof ApiError && error.status === 422) {
        restart(error.detail)
      } else {
        setAlertMessage(genericErrorMessage)
      }
    }

    setBusy(false)
  }

  const typos = countTypos(typedText, sentence.slice(0, typedText.length))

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
        <form className={styles.form} onSubmit={(event) => void handleSubmit(event)}>
          <TypingStage
            inputRef={inputRef}
            inputProps={inputProps}
            readOnly={busy}
            error={typoLimitHit}
            actions={
              <>
                <div className={styles.attempts}>
                  <AttemptPips
                    total={totalAttempts}
                    used={totalAttempts - challenge.attempts_left}
                  />
                  <span className={styles.hint}>
                    After {totalAttempts} attempts, you'll go back to sign in.
                  </span>
                </div>

                <div className={styles.verify}>
                  {!isComplete && (
                    <span className={styles.hint}>Finish the sentence to verify</span>
                  )}
                  <Button type="submit" disabled={!isComplete} busy={busy}>
                    {busy ? 'Verifying' : 'Verify'}
                  </Button>
                </div>
              </>
            }
          >
            <SentenceDisplay sentence={challenge.text} typedText={typedText} />

            {alertMessage && <Alert>{alertMessage}</Alert>}

            <HiddenRhythmNote>
              Your rhythm stays hidden while you type, so watching it doesn't change it. You'll see
              it after you verify.
            </HiddenRhythmNote>

            <TypoRules typos={typos} maxTypos={challenge.max_typos} />
          </TypingStage>
        </form>
      )}
    </PageShell>
  )
}
