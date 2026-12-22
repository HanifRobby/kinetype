import { Link } from 'react-router'
import { fetchAdaptiveState } from '../../shared/api/adaptiveApi'
import { useLoad } from '../../shared/api/useLoad'
import { formatDateTime } from '../../shared/format/formatDate'
import styles from './ProfileChangesSection.module.css'

export function ProfileChangesSection() {
  const { data } = useLoad(fetchAdaptiveState)

  if (!data || data.changes.length === 0) {
    return null
  }

  return (
    <section className={styles.section} aria-labelledby="profile-changes-heading">
      <h2 id="profile-changes-heading" className={styles.heading}>
        Profile changes
      </h2>

      <div className={styles.scroll}>
        <table className={styles.table} aria-label="Profile changes">
          <thead>
            <tr>
              <th>Date</th>
              <th>Check</th>
              <th>Threshold</th>
            </tr>
          </thead>
          <tbody>
            {data.changes.map((change) => (
              <tr key={change.id}>
                <td className={styles.date}>{formatDateTime(change.created_at)}</td>
                <td>
                  <Link to={`/inspect/attempt/${change.attempt_id}`}>
                    Check #{change.attempt_id}
                  </Link>
                  {change.sentence && <span className={styles.sentence}> {change.sentence}</span>}
                </td>
                <td className={styles.threshold}>
                  {change.threshold_before.toFixed(2)} → {change.threshold_after.toFixed(2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
