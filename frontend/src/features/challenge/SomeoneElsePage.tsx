import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { ApiError } from '../../shared/api/client'
import type { SomeoneElseOutcome, SomeoneElseSentence } from '../../shared/api/types'
import { useSession } from '../../shared/session/useSession'
import { countTypos } from '../../shared/typing/countTypos'
import { SentenceDisplay } from '../../shared/typing/SentenceDisplay'
import { TypingStage } from '../../shared/typing/TypingStage'
import { useKeystrokeCapture } from '../../shared/typing/useKeystrokeCapture'
import { Alert } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { LoadError } from '../../shared/ui/LoadError'
import { genericErrorMessage } from '../../shared/ui/messages'
import { PageHeading } from '../../shared/ui/PageHeading'
import { PageShell } from '../../shared/ui/PageShell'
import { Spinner } from '../../shared/ui/Spinner'
import { fetchSomeoneElseSentence, submitSomeoneElse } from './challengeApi'
import styles from './ChallengePage.module.css'
import type { ResultState } from './resultState'
import { HiddenRhythmNote, TypoRules } from './TypingNotes'

const tooManyTypos =
  'Too many typos to compare the rhythm. Start this sentence again. Nothing was saved.'
const notEnoughData = 'Type a little more naturally and try again'

export function SomeoneElsePage() {
  const { session } = useSession()
  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement>(null)

  const [sentence, setSentence] = useState<SomeoneElseSentence | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [alertMessage, setAlertMessage] = useState<string>()
  const [typoLimitHit, setTypoLimitHit] = useState(false)

  const text = sentence?.text ?? ''
  const { typedText, events, isComplete, inputProps, reset } = useKeystrokeCapture(text)

  const loadSentence = useCallback(
    () =>
      fetchSomeoneElseSentence().then(
        (nextSentence) => {
          setSentence(nextSentence)
          return true
        },
        () => {
          setSentence(null)
          setLoadFailed(true)
          return false
        },
      ),
    [],
  )

  useEffect(() => {
    void loadSentence()
  }, [loadSentence])

  useEffect(() => {
    inputRef.current?.focus()
  }, [sentence])

  function retryLoad() {
    setLoadFailed(false)
    reset()
    void loadSentence()
  }

  function restart(message: string) {
    setAlertMessage(message)
    reset()
    inputRef.current?.focus()
  }

  async function handleOutcome(outcome: SomeoneElseOutcome) {
    if (outcome.result) {
      const state: ResultState = { result: outcome.result, attemptsLeft: 0 }
      navigate(`/result/${outcome.result.id}`, { state })
      return
    }

    if (outcome.status === 'too_many_typos') {
      setTypoLimitHit(true)
      restart(tooManyTypos)
      return
    }

    if (await loadSentence()) {
      restart(notEnoughData)
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!sentence || !isComplete || busy) {
      return
    }

    setBusy(true)
    setAlertMessage(undefined)
    setTypoLimitHit(false)

    try {
      await handleOutcome(
        await submitSomeoneElse({
          sentence_id: sentence.sentence_id,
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

  const typos = countTypos(typedText, text.slice(0, typedText.length))

  return (
    <PageShell headerMode="app" grid>
      <PageHeading
        title="Let someone else try"
        intro={`Hand the keyboard to someone else. They type the sentence for ${session.username ?? 'this'}'s account.`}
      />

      {!sentence && !loadFailed && <Spinner label="Loading sentence" />}

      {loadFailed && <LoadError message="Could not load the sentence." onRetry={retryLoad} />}

      {sentence && (
        <form className={styles.form} onSubmit={(event) => void handleSubmit(event)}>
          <TypingStage
            inputRef={inputRef}
            inputProps={inputProps}
            readOnly={busy}
            error={typoLimitHit}
            actions={
              <>
                <span className={styles.hint}>
                  Saved as someone else. It never locks the account or changes the profile.
                </span>

                <div className={styles.verify}>
                  {!isComplete && (
                    <span className={styles.hint}>Finish the sentence to score it</span>
                  )}
                  <Button type="submit" disabled={!isComplete} busy={busy}>
                    {busy ? 'Scoring' : 'Score this attempt'}
                  </Button>
                </div>
              </>
            }
          >
            <SentenceDisplay sentence={sentence.text} typedText={typedText} />

            {alertMessage && <Alert>{alertMessage}</Alert>}

            <HiddenRhythmNote>
              The rhythm stays hidden while they type. The result shows how close it came.
            </HiddenRhythmNote>

            <TypoRules typos={typos} maxTypos={sentence.max_typos} />
          </TypingStage>
        </form>
      )}
    </PageShell>
  )
}
