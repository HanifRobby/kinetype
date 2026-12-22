import { useCallback } from 'react'
import { Link, Navigate, useLocation, useParams } from 'react-router'
import { fetchAttempt } from '../../shared/api/attemptsApi'
import type { AttemptResult } from '../../shared/api/types'
import { useLoad } from '../../shared/api/useLoad'
import { attemptLabelDisplay } from '../../shared/format/attemptLabelDisplay'
import { verdictLabel } from '../../shared/format/verdictLabel'
import { useSession } from '../../shared/session/useSession'
import { ButtonLink } from '../../shared/ui/ButtonLink'
import { PageShell } from '../../shared/ui/PageShell'
import { Spinner } from '../../shared/ui/Spinner'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { BiggestDifferences } from './BiggestDifferences'
import { paceSentence } from './paceSentence'
import type { ResultState } from './resultState'
import styles from './ResultPage.module.css'
import { ScoreMeter } from './ScoreMeter'

function attemptsLeftText(attemptsLeft: number) {
  const noun = attemptsLeft === 1 ? 'attempt' : 'attempts'
  return `${attemptsLeft} ${noun} left. After that, you'll go back to sign in.`
}

function ownerCopy(result: AttemptResult, username: string) {
  return result.accepted
    ? {
        title: `Welcome back, ${username}`.trim(),
        explain: `${result.pairs_within_range} of ${result.shared_pairs} key pairs were within your usual range.`,
      }
    : {
        title: "Your rhythm didn't match this time",
        explain: `Only ${result.pairs_within_range} of ${result.shared_pairs} key pairs were within your usual range. A new keyboard, a cold hand or rushing can do this.`,
      }
}

function someoneElseCopy(result: AttemptResult, username: string) {
  return result.accepted
    ? {
        title: `Someone else passed as ${username}`,
        explain: `${result.pairs_within_range} of ${result.shared_pairs} key pairs were within ${username}'s usual range, so this attempt got in.`,
      }
    : {
        title: `Someone else didn't pass as ${username}`,
        explain: `Only ${result.pairs_within_range} of ${result.shared_pairs} key pairs were within ${username}'s usual range.`,
      }
}

export function ResultPage() {
  const { session, loading, verified } = useSession()
  const { attemptId = '' } = useParams()
  const routedState = useLocation().state as ResultState | null

  const shouldFetch = !routedState?.result && verified
  const loadAttempt = useCallback(() => fetchAttempt(Number(attemptId)), [attemptId])
  const { data: fetchedResult, failed: fetchFailed } = useLoad(loadAttempt, shouldFetch)

  const result = routedState?.result ?? fetchedResult
  const headerMode = verified ? 'app' : 'pending'

  if (routedState?.result === null) {
    return (
      <PageShell headerMode={headerMode}>
        <div className={`${styles.verdict} ${styles.danger}`}>
          <div className={styles.summary}>
            <div className={styles.text}>
              <StatusBadge tone="danger">Not verified</StatusBadge>
              <h1>Your rhythm didn't match this time</h1>
              <p className={styles.explain}>
                The score and the key pairs of this check are in your profile after you sign in.
              </p>
            </div>
          </div>
        </div>

        <OwnerActions accepted={false} attemptsLeft={routedState.attemptsLeft} />
      </PageShell>
    )
  }

  if (!result) {
    if (loading || (shouldFetch && !fetchFailed)) {
      return (
        <PageShell headerMode={headerMode}>
          <Spinner label="Loading result" />
        </PageShell>
      )
    }

    return <Navigate to="/challenge" replace />
  }

  const margin = Math.abs(result.score - result.threshold).toFixed(2)
  const display = attemptLabelDisplay[result.label]
  const copy = (display.isOwner ? ownerCopy : someoneElseCopy)(result, session.username ?? '')

  return (
    <PageShell headerMode={headerMode}>
      <div className={`${styles.verdict} ${result.accepted ? styles.success : styles.danger}`}>
        <div className={styles.summary}>
          <div className={styles.text}>
            <StatusBadge tone={result.accepted ? 'success' : 'danger'}>
              {verdictLabel(result.accepted, result.label)}
            </StatusBadge>
            <h1>{copy.title}</h1>
            <p className={styles.explain}>{copy.explain}</p>
          </div>

          <div className={styles.scoreBlock}>
            <span className={styles.score}>{result.score.toFixed(2)}</span>
            <span className={styles.margin}>
              {margin} {result.accepted ? 'above' : 'below'} threshold
            </span>
          </div>
        </div>

        <ScoreMeter score={result.score} threshold={result.threshold} accepted={result.accepted} />
      </div>

      <BiggestDifferences
        pairs={result.pairs}
        paceText={
          result.pace_ratio === null ? undefined : paceSentence(result.pace_ratio, result.label)
        }
        typist={display.name}
      />

      {!display.isOwner ? (
        <div className={styles.actions}>
          <Link to="/profile" className={styles.secondaryLink}>
            Back to your profile
          </Link>

          <ButtonLink to="/someone-else">Let someone else try again</ButtonLink>
        </div>
      ) : (
        <OwnerActions accepted={result.accepted} attemptsLeft={routedState?.attemptsLeft} />
      )}
    </PageShell>
  )
}

type OwnerActionsProps = {
  accepted: boolean
  attemptsLeft: number | undefined
}

function OwnerActions({ accepted, attemptsLeft }: OwnerActionsProps) {
  return (
    <div className={styles.actions}>
      {accepted ? (
        <Link to="/profile" className={styles.secondaryLink}>
          See every key pair
        </Link>
      ) : (
        <span className={styles.hint}>
          {attemptsLeft !== undefined && attemptsLeftText(attemptsLeft)}
        </span>
      )}

      <ButtonLink to={accepted ? '/profile' : '/challenge'}>
        {accepted ? 'Continue to your profile' : 'Try a new sentence'}
      </ButtonLink>
    </div>
  )
}
