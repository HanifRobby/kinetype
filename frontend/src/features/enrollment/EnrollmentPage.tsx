import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { ApiError } from '../../shared/api/client'
import type { EnrollmentStep } from '../../shared/api/types'
import { useSession } from '../../shared/session/useSession'
import { RhythmTrack } from '../../shared/typing/RhythmTrack'
import { SentenceDisplay } from '../../shared/typing/SentenceDisplay'
import { TypingStage } from '../../shared/typing/TypingStage'
import { useKeystrokeCapture } from '../../shared/typing/useKeystrokeCapture'
import { Button } from '../../shared/ui/Button'
import { Alert } from '../../shared/ui/Alert'
import { LoadError } from '../../shared/ui/LoadError'
import { genericErrorMessage } from '../../shared/ui/messages'
import { PageHeading } from '../../shared/ui/PageHeading'
import { PageShell } from '../../shared/ui/PageShell'
import { ProgressSegments } from '../../shared/ui/ProgressSegments'
import { Spinner } from '../../shared/ui/Spinner'
import { fetchNextStep, submitSample } from './enrollmentApi'
import styles from './EnrollmentPage.module.css'

type ReadyStep = EnrollmentStep & { sentence_id: number; text: string }

export function EnrollmentPage() {
  const { refresh, signOut } = useSession()
  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement>(null)

  const [step, setStep] = useState<ReadyStep | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [alertMessage, setAlertMessage] = useState<string>()

  const { typedText, events, isComplete, inputProps, reset } = useKeystrokeCapture(step?.text ?? '')

  const loadStep = useCallback(
    () =>
      fetchNextStep().then(
        async (nextStep) => {
          if (nextStep.text === null || nextStep.sentence_id === null) {
            await refresh()
            navigate('/profile')
            return
          }

          setStep({ ...nextStep, sentence_id: nextStep.sentence_id, text: nextStep.text })
        },
        () => {
          setStep(null)
          setLoadFailed(true)
        },
      ),
    [refresh, navigate],
  )

  useEffect(() => {
    void loadStep()
  }, [loadStep])

  useEffect(() => {
    inputRef.current?.focus()
  }, [step])

  function retryLoad() {
    setLoadFailed(false)
    void loadStep()
  }

  function redo() {
    reset()
    inputRef.current?.focus()
  }

  async function saveAndFinishLater() {
    await signOut()
    navigate('/')
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!step || !isComplete || busy) {
      return
    }

    setBusy(true)
    setAlertMessage(undefined)

    try {
      const progress = await submitSample({
        sentence_id: step.sentence_id,
        typed_text: typedText,
        events,
      })

      if (progress.profile_ready) {
        await refresh()
        navigate('/profile')
        return
      }

      await loadStep()
      reset()
    } catch (error) {
      if (error instanceof ApiError && error.status === 422) {
        setAlertMessage(error.detail)
        redo()
      } else {
        setAlertMessage(genericErrorMessage)
      }
    }

    setBusy(false)
  }

  return (
    <PageShell headerMode="app" grid>
      <PageHeading
        title="Build your typing profile"
        intro="Type five short sentences the way you normally type. KineType learns your rhythm from them."
      />

      {!step && !loadFailed && <Spinner label="Loading sentence" />}

      {loadFailed && <LoadError message="Could not load the sentence." onRetry={retryLoad} />}

      {step && (
        <form className={styles.form} onSubmit={(event) => void handleSubmit(event)}>
          <div className={styles.progress}>
            <ProgressSegments total={step.required} done={step.completed} />
            <span className={styles.counter}>
              Sentence {step.completed + 1} of {step.required}
            </span>
          </div>

          {alertMessage && <Alert>{alertMessage}</Alert>}

          <TypingStage
            inputRef={inputRef}
            inputProps={inputProps}
            readOnly={busy}
            actions={
              <>
                <div className={styles.links}>
                  <button type="button" className={styles.link} disabled={busy} onClick={redo}>
                    Redo this sentence
                  </button>
                  <button
                    type="button"
                    className={`${styles.link} ${styles.muted}`}
                    disabled={busy}
                    onClick={() => void saveAndFinishLater()}
                  >
                    Save and finish later
                  </button>
                </div>

                <div className={styles.next}>
                  {!isComplete && (
                    <span className={styles.hint}>Finish the sentence to continue</span>
                  )}
                  <Button type="submit" disabled={!isComplete} busy={busy}>
                    Next sentence
                  </Button>
                </div>
              </>
            }
          >
            <SentenceDisplay sentence={step.text} typedText={typedText} />
            <RhythmTrack events={events} visible />
          </TypingStage>
        </form>
      )}

      <p className={styles.hint}>
        Changed your mind? <Link to="/delete-account">Delete my account</Link>
      </p>
    </PageShell>
  )
}
