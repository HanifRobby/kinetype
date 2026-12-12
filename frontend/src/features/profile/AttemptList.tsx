import type { AttemptSummary } from '../../shared/api/types'
import { formatDateTime } from '../../shared/format/formatDate'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import styles from './AttemptList.module.css'

type AttemptListProps = {
  attempts: AttemptSummary[]
  totalCount: number
  selectedId: number
  onSelect: (attemptId: number) => void
}

export function AttemptList({ attempts, totalCount, selectedId, onSelect }: AttemptListProps) {
  return (
    <section className={styles.list}>
      <h2>Recent checks</h2>

      {attempts.map((attempt) => (
        <button
          key={attempt.id}
          type="button"
          className={styles.row}
          aria-current={attempt.id === selectedId ? 'true' : undefined}
          onClick={() => onSelect(attempt.id)}
        >
          <span className={styles.summary}>
            <span>{formatDateTime(attempt.created_at)}</span>
            <span className={styles.score}>score {attempt.score.toFixed(2)}</span>
          </span>

          <StatusBadge tone={attempt.accepted ? 'success' : 'danger'}>
            {attempt.accepted ? 'Verified' : 'Not verified'}
          </StatusBadge>
        </button>
      ))}

      {totalCount > attempts.length && (
        <p className={styles.count}>
          Showing the latest {attempts.length} of {totalCount} checks
        </p>
      )}
    </section>
  )
}
