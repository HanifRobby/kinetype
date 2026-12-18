import { useCallback } from 'react'
import { Link } from 'react-router'
import { fetchAttempt } from '../../shared/api/attemptsApi'
import { useLoad } from '../../shared/api/useLoad'
import { attemptLabelDisplay } from '../../shared/format/attemptLabelDisplay'
import { formatDateTime } from '../../shared/format/formatDate'
import { LoadError } from '../../shared/ui/LoadError'
import { Spinner } from '../../shared/ui/Spinner'
import styles from './CheckDetails.module.css'
import { PairTable } from './PairTable'
import { TagEditor } from './TagEditor'

type CheckDetailsProps = {
  attemptId: number
  tags: string[]
  onTagsSaved: () => void
}

export function CheckDetails({ attemptId, tags, onTagsSaved }: CheckDetailsProps) {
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

  const display = attemptLabelDisplay[attempt.label]

  return (
    <section className={styles.details}>
      <div className={styles.heading}>
        <h2>Why this check scored {attempt.score.toFixed(2)}</h2>
        <span className={styles.when}>
          {formatDateTime(attempt.created_at)}
          <Link to={`/inspect/attempt/${attempt.id}`} className={styles.inspect}>
            Inspect keystrokes
          </Link>
        </span>
      </div>

      <p className={styles.explain}>
        Each row is a key pair from this check that is also in your profile. Pause is the time from
        one key press to the next. Distance is how far {display.distanceSubject} were from your
        usual pause, measured in your usual spread. Under 1 is normal for you.
      </p>

      <PairTable pairs={attempt.pairs} />

      <TagEditor attemptId={attemptId} tags={tags} onSaved={onTagsSaved} />
    </section>
  )
}
