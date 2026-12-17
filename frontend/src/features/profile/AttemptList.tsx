import { useId } from 'react'
import type { AttemptSummary } from '../../shared/api/types'
import { attemptLabelDisplay } from '../../shared/format/attemptLabelDisplay'
import { formatDateTime } from '../../shared/format/formatDate'
import { verdictLabel } from '../../shared/format/verdictLabel'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import styles from './AttemptList.module.css'

type AttemptListProps = {
  attempts: AttemptSummary[]
  totalCount: number
  selectedId: number | undefined
  onSelect: (attemptId: number) => void
  tags: string[]
  activeTag: string | null
  onTagChange: (tag: string | null) => void
}

export function AttemptList({
  attempts,
  totalCount,
  selectedId,
  onSelect,
  tags,
  activeTag,
  onTagChange,
}: AttemptListProps) {
  const filterId = useId()

  return (
    <section className={styles.list}>
      <div className={styles.heading}>
        <h2>Recent checks</h2>

        {tags.length > 0 && (
          <span className={styles.filter}>
            <label htmlFor={filterId}>Filter by tag</label>
            <select
              id={filterId}
              value={activeTag ?? ''}
              onChange={(event) => onTagChange(event.target.value || null)}
            >
              <option value="">All checks</option>
              {tags.map((tag) => (
                <option key={tag} value={tag}>
                  {tag}
                </option>
              ))}
            </select>
          </span>
        )}
      </div>

      {attempts.length === 0 && <p className={styles.count}>No checks have this tag.</p>}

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
            <span className={styles.score}>
              {attemptLabelDisplay[attempt.label].name} · score {attempt.score.toFixed(2)}
            </span>
            {attempt.tags.length > 0 && (
              <span className={styles.tags}>{attempt.tags.join(' · ')}</span>
            )}
          </span>

          <StatusBadge tone={attempt.accepted ? 'success' : 'danger'}>
            {verdictLabel(attempt.accepted, attempt.label)}
          </StatusBadge>
        </button>
      ))}

      {totalCount > attempts.length && (
        <p className={styles.count}>
          Showing the latest {attempts.length} of {totalCount}{' '}
          {activeTag ? 'tagged checks' : 'checks'}
        </p>
      )}
    </section>
  )
}
