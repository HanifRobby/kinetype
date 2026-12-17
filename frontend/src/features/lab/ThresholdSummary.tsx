import type { ThresholdReplay } from '../../shared/api/types'
import { Card } from '../../shared/ui/Card'
import styles from './LabPage.module.css'

function formatScore(score: number | null) {
  return score === null ? 'no score' : score.toFixed(2)
}

export function ThresholdSummary({ threshold }: { threshold: ThresholdReplay }) {
  const scored = threshold.leave_one_out_scores.filter((score) => score !== null)
  const lowest = Math.min(...scored)
  const others = threshold.leave_one_out_scores.length - 1

  return (
    <Card aria-labelledby="lab-threshold">
      <h2 id="lab-threshold" className={styles.heading}>
        Threshold
      </h2>

      <div className={styles.stats}>
        <div className={styles.stat}>
          <span className={styles.statLabel}>Lab</span>
          <span className={styles.statValue}>{threshold.value.toFixed(2)}</span>
        </div>
        <div className={styles.stat}>
          <span className={styles.statLabel}>Default</span>
          <span className={`${styles.statValue} ${styles.muted}`}>
            {threshold.default_value.toFixed(2)}
          </span>
        </div>
      </div>

      {threshold.method === 'leave_one_out' ? (
        <p className={styles.explain}>
          Each enrollment sentence was scored against a profile built from the other {others}:{' '}
          <span className={styles.mono}>
            {threshold.leave_one_out_scores.map(formatScore).join(', ')}
          </span>
          . The lowest, <span className={styles.mono}>{lowest.toFixed(2)}</span>, minus the margin{' '}
          <span className={styles.mono}>{threshold.margin.toFixed(2)}</span> gives{' '}
          <span className={styles.mono}>{threshold.value.toFixed(2)}</span>.
        </p>
      ) : (
        <p className={styles.explain}>
          Only {scored.length} of {threshold.leave_one_out_scores.length} enrollment sentences could
          be scored against the others, so the fallback threshold{' '}
          <span className={styles.mono}>{threshold.value.toFixed(2)}</span> is used.
        </p>
      )}
    </Card>
  )
}
