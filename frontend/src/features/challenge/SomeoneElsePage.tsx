import type { FormEvent } from 'react'
import { useNavigate } from 'react-router'
import type { SomeoneElseOutcome } from '../../shared/api/types'
import { useSession } from '../../shared/session/useSession'
import { SentenceDisplay } from '../../shared/typing/SentenceDisplay'
import { TypingStage } from '../../shared/typing/TypingStage'
import { Alert } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { LoadError } from '../../shared/ui/LoadError'
import { PageHeading } from '../../shared/ui/PageHeading'
import { PageShell } from '../../shared/ui/PageShell'
import { Spinner } from '../../shared/ui/Spinner'
import { fetchSomeoneElseSentence, submitSomeoneElse } from './challengeApi'
import styles from './ChallengePage.module.css'
import type { ResultState } from './resultState'
import { HiddenRhythmNote, TypoRules } from './TypingNotes'
import { useTypingCheck } from './useTypingCheck'

const tooManyTypos =
  'Too many typos to compare the rhythm. Start this sentence again. Nothing was saved.'
const notEnoughData = 'Type a little more naturally and try again'

export function SomeoneElsePage() {
  const { session } = useSession()
  const navigate = useNavigate()

  const check = useTypingCheck(fetchSomeoneElseSentence)
  const {
    sentence,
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

  async function handleOutcome(outcome: SomeoneElseOutcome) {
    if (outcome.result) {
      const state: ResultState = { result: outcome.result, attemptsLeft: 0 }
      navigate(`/result/${outcome.result.id}`, { state })
      return
    }

    if (outcome.status === 'too_many_typos') {
      check.rejectTypos(tooManyTypos)
      return
    }

    await check.loadNewSentence(notEnoughData)
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void check.submit(async (submission) => handleOutcome(await submitSomeoneElse(submission)))
  }

  return (
    <PageShell headerMode="app" grid>
      <PageHeading
        title="Let someone else try"
        intro={`Hand the keyboard to someone else. They type the sentence for ${session.username ?? 'this'}'s account.`}
      />

      {!sentence && !loadFailed && <Spinner label="Loading sentence" />}

      {loadFailed && <LoadError message="Could not load the sentence." onRetry={retryLoad} />}

      {sentence && (
        <form className={styles.form} onSubmit={handleSubmit}>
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
