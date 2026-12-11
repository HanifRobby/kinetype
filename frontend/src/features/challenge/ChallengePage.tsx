import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { ApiError } from '../../shared/api/client'
import type { ChallengeOutcome, ChallengeSentence } from '../../shared/api/types'
import { useSession } from '../../shared/session/useSession'
import { countTypos } from '../../shared/typing/countTypos'
import { SentenceDisplay } from '../../shared/typing/SentenceDisplay'
import { useKeystrokeCapture } from '../../shared/typing/useKeystrokeCapture'
import { AttemptPips } from '../../shared/ui/AttemptPips'
import { Button } from '../../shared/ui/Button'
import { Header } from '../../shared/ui/Header'
import { Spinner } from '../../shared/ui/Spinner'
import { fetchChallenge, submitChallenge } from './challengeApi'
import styles from './ChallengePage.module.css'
import type { ResultState } from './resultState'

const totalAttempts = 3
const genericError = 'Something went wrong. Try again.'
const tooManyTypos =
  'Too many typos to compare your rhythm. Start this sentence again. This does not count as an attempt.'
const notEnoughData = 'Type a little more naturally and try again'
const lockedOutMessage = 'Too many attempts. Sign in again.'

export function ChallengePage() {
  const { refresh } = useSession()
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
      fetchChallenge().then(setChallenge, (error: unknown) => {
        if (error instanceof ApiError && error.status === 409) {
          navigate('/enroll')
          return
        }

        setChallenge(null)
        setLoadFailed(true)
      }),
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

    await loadChallenge()
    restart(notEnoughData)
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
        setAlertMessage(genericError)
      }
    }

    setBusy(false)
  }

  const typos = countTypos(typedText, sentence.slice(0, typedText.length))

  return (
    <div className={styles.page}>
      <Header mode="pending" />

      <main className={styles.main}>
        <section className={styles.content}>
          <div className={styles.heading}>
            <span className={styles.step}>Password accepted. Step 2 of 2</span>
            <h1>Confirm it's you</h1>
            <p className={styles.intro}>
              Type the sentence below the way you normally type. It is new each time, so there is
              nothing to memorise.
            </p>
          </div>

          {!challenge && !loadFailed && <Spinner label="Loading sentence" />}

          {loadFailed && (
            <div className={styles.loadError}>
              <p role="alert" className={styles.alert}>
                Could not load the sentence.
              </p>
              <Button variant="secondary" onClick={retryLoad}>
                Try again
              </Button>
            </div>
          )}

          {challenge && (
            <form className={styles.form} onSubmit={(event) => void handleSubmit(event)}>
              <div
                className={`${styles.stage} ${typoLimitHit ? styles.stageError : ''}`}
                onClick={() => inputRef.current?.focus()}
              >
                <input
                  {...inputProps}
                  ref={inputRef}
                  readOnly={busy}
                  aria-label="Type the sentence shown"
                  className={styles.input}
                />
                <SentenceDisplay sentence={challenge.text} typedText={typedText} />

                {alertMessage && (
                  <p role="alert" className={styles.alert}>
                    {alertMessage}
                  </p>
                )}

                <div className={styles.hiddenNote}>
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M9.9 4.2A9 9 0 0 1 21 12a9 9 0 0 1-1.6 3" />
                    <path d="M6.6 6.6A9 9 0 0 0 3 12s3 7 9 7a9 9 0 0 0 5.4-1.6" />
                    <path d="m2 2 20 20" />
                  </svg>
                  <span>
                    Your rhythm stays hidden while you type, so watching it doesn't change it.
                    You'll see it after you verify.
                  </span>
                </div>

                <div className={styles.rules}>
                  <span>
                    Paste is off here. Up to {challenge.max_typos} typos are fine; fix them as you
                    normally would.
                  </span>
                  <span
                    className={typos > challenge.max_typos ? styles.overLimit : undefined}
                    aria-live="polite"
                  >
                    Typos {typos} of {challenge.max_typos}
                  </span>
                </div>
              </div>

              <div className={styles.actions}>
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
              </div>
            </form>
          )}
        </section>
      </main>
    </div>
  )
}
