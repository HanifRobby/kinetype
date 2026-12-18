import type { AdaptiveReplaySummary, ThresholdReplay } from '../../shared/api/types'
import { Card } from '../../shared/ui/Card'
import styles from './LabPage.module.css'

function formatScore(score: number | null) {
  return score === null ? 'no score' : score.toFixed(2)
}

type ThresholdSummaryProps = {
  threshold: ThresholdReplay
  adaptive?: AdaptiveReplaySummary | null
}

export function ThresholdSummary({ threshold, adaptive = null }: ThresholdSummaryProps) {
  const scored = threshold.leave_one_out_scores.filter((score) => score !== null)
  const lowest = Math.min(...scored)
  const others = threshold.leave_one_out_scores.length - 1
  const sampleDescription = adaptive
    ? `Each sample in the ${threshold.leave_one_out_scores.length}-sample window was scored against the other ${others}:`
    : `Each enrollment sentence was scored against a profile built from the other ${others}:`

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
        {adaptive && (
          <div className={styles.stat}>
            <span className={styles.statLabel}>Initial</span>
            <span className={`${styles.statValue} ${styles.muted}`}>
              {adaptive.initial_threshold.toFixed(2)}
            </span>
          </div>
        )}
        <div className={styles.stat}>
          <span className={styles.statLabel}>Default</span>
          <span className={`${styles.statValue} ${styles.muted}`}>
            {threshold.default_value.toFixed(2)}
          </span>
        </div>
      </div>

      {threshold.method === 'leave_one_out' ? (
        <p className={styles.explain}>
          {sampleDescription}{' '}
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
