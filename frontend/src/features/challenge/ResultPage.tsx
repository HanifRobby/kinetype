import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useParams } from 'react-router'
import type { AttemptResult } from '../../shared/api/types'
import { useSession } from '../../shared/session/useSession'
import { Header } from '../../shared/ui/Header'
import { Spinner } from '../../shared/ui/Spinner'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { BiggestDifferences } from './BiggestDifferences'
import { fetchAttempt } from './challengeApi'
import { paceSentence } from './paceSentence'
import type { ResultState } from './resultState'
import styles from './ResultPage.module.css'
import { ScoreMeter } from './ScoreMeter'

function attemptsLeftText(attemptsLeft: number) {
  const noun = attemptsLeft === 1 ? 'attempt' : 'attempts'
  return `${attemptsLeft} ${noun} left. After that, you'll go back to sign in.`
}

export function ResultPage() {
  const { session, loading } = useSession()
  const { attemptId = '' } = useParams()
  const routedState = useLocation().state as ResultState | null

  const [fetchedResult, setFetchedResult] = useState<AttemptResult | null>(null)
  const [fetchFailed, setFetchFailed] = useState(false)

  const shouldFetch = !routedState?.result && session.stage === 'verified'

  useEffect(() => {
    if (shouldFetch) {
      fetchAttempt(attemptId).then(setFetchedResult, () => setFetchFailed(true))
    }
  }, [shouldFetch, attemptId])

  const result = routedState?.result ?? fetchedResult

  if (!result) {
    if (loading || (shouldFetch && !fetchFailed)) {
      return <Spinner label="Loading result" />
    }

    return <Navigate to="/challenge" replace />
  }

  const margin = Math.abs(result.score - result.threshold).toFixed(2)

  return (
    <div className={styles.page}>
      <Header mode={session.stage === 'verified' ? 'app' : 'pending'} />

      <main className={styles.main}>
        <section className={styles.content}>
          <div className={`${styles.verdict} ${result.accepted ? styles.success : styles.danger}`}>
            <div className={styles.summary}>
              <div className={styles.text}>
                <StatusBadge tone={result.accepted ? 'success' : 'danger'}>
                  {result.accepted ? 'Verified' : 'Not verified'}
                </StatusBadge>
                <h1>
                  {result.accepted
                    ? `Welcome back, ${session.username ?? ''}`.trim()
                    : "Your rhythm didn't match this time"}
                </h1>
                <p className={styles.explain}>
                  {result.accepted
                    ? `${result.pairs_within_range} of ${result.shared_pairs} key pairs were within your usual range.`
                    : `Only ${result.pairs_within_range} of ${result.shared_pairs} key pairs were within your usual range. A new keyboard, a cold hand or rushing can do this.`}
                </p>
              </div>

              <div className={styles.scoreBlock}>
                <span className={styles.score}>{result.score.toFixed(2)}</span>
                <span className={styles.margin}>
                  {margin} {result.accepted ? 'above' : 'below'} threshold
                </span>
              </div>
            </div>

            <ScoreMeter
              score={result.score}
              threshold={result.threshold}
              accepted={result.accepted}
            />
          </div>

          <BiggestDifferences
            pairs={result.pairs}
            paceText={result.pace_ratio === null ? undefined : paceSentence(result.pace_ratio)}
          />

          <div className={styles.actions}>
            {result.accepted ? (
              <Link to="/profile" className={styles.secondaryLink}>
                See every key pair
              </Link>
            ) : (
              <span className={styles.hint}>
                {routedState && attemptsLeftText(routedState.attemptsLeft)}
              </span>
            )}

            <Link to={result.accepted ? '/profile' : '/challenge'} className={styles.primaryLink}>
              {result.accepted ? 'Continue to your profile' : 'Try a new sentence'}
            </Link>
          </div>
        </section>
      </main>
    </div>
  )
}
