import type { AttemptReplay } from '../../shared/api/types'
import { formatDateTime } from '../../shared/format/formatDate'
import { Card } from '../../shared/ui/Card'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import styles from './LabPage.module.css'

export function Decision({ score, accepted }: { score: number | null; accepted: boolean | null }) {
  if (score === null || accepted === null) {
    return <span className={styles.muted}>No score</span>
  }

  return (
    <span className={styles.decision}>
      <span className={styles.mono}>{score.toFixed(2)}</span>
      <StatusBadge tone={accepted ? 'success' : 'danger'}>
        {accepted ? 'Verified' : 'Not verified'}
      </StatusBadge>
    </span>
  )
}

export function ChangedDecisions({ attempts }: { attempts: AttemptReplay[] }) {
  return (
    <Card aria-labelledby="lab-changed">
      <h2 id="lab-changed" className={styles.heading}>
        Changed decisions
      </h2>

      {attempts.length === 0 ? (
        <p className={styles.muted}>No decision changes with these settings.</p>
      ) : (
        <div className={styles.scroll}>
          <table className={styles.table} aria-labelledby="lab-changed">
            <thead>
              <tr>
                <th>Check</th>
                <th>Default</th>
                <th>Lab</th>
              </tr>
            </thead>
            <tbody>
              {attempts.map((attempt) => (
                <tr key={attempt.id}>
                  <td>{formatDateTime(attempt.created_at)}</td>
                  <td>
                    <Decision score={attempt.original_score} accepted={attempt.original_accepted} />
                  </td>
                  <td>
                    <Decision score={attempt.new_score} accepted={attempt.new_accepted} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}
