import { useCallback } from 'react'
import { fetchAttempt } from '../../shared/api/attemptsApi'
import { useLoad } from '../../shared/api/useLoad'
import { formatDateTime } from '../../shared/format/formatDate'
import { LoadError } from '../../shared/ui/LoadError'
import { Spinner } from '../../shared/ui/Spinner'
import styles from './CheckDetails.module.css'
import { PairTable } from './PairTable'

type CheckDetailsProps = {
  attemptId: number
}

export function CheckDetails({ attemptId }: CheckDetailsProps) {
  const loadAttempt = useCallback(() => fetchAttempt(attemptId), [attemptId])
  const { data: attempt, failed, retry } = useLoad(loadAttempt)

  if (failed) {
    return (
      <section className={styles.details}>
        <LoadError message="This check could not load." onRetry={retry} />
      </section>
    )
  }

  if (!attempt) {
    return (
      <section className={styles.details}>
        <Spinner label="Loading check" />
      </section>
    )
  }

  return (
    <section className={styles.details}>
      <div className={styles.heading}>
        <h2>Why this check scored {attempt.score.toFixed(2)}</h2>
        <span className={styles.when}>{formatDateTime(attempt.created_at)}</span>
      </div>

      <p className={styles.explain}>
        Each row is a key pair from this check that is also in your profile. Pause is the time from
        one key press to the next. Distance is how far you were from your usual pause, measured in
        your usual spread. Under 1 is normal for you.
      </p>

      <PairTable pairs={attempt.pairs} />
    </section>
  )
}
