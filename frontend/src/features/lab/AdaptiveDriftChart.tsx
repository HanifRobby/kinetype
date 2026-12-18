import type { AdaptiveReplaySummary } from '../../shared/api/types'
import { formatDay } from '../../shared/format/formatDate'
import { Card } from '../../shared/ui/Card'
import styles from './AdaptiveDriftChart.module.css'
import labStyles from './LabPage.module.css'

type AdaptiveDriftChartProps = {
  adaptive: AdaptiveReplaySummary
  poisonAttemptId?: number | null
}

const width = 640
const plotLeft = 48
const plotRight = 616
const plotTop = 20
const plotBottom = 176
const ticks = [0, 0.25, 0.5, 0.75, 1]

function yOf(value: number) {
  return plotBottom - value * (plotBottom - plotTop)
}

function xOf(index: number, total: number) {
  if (total <= 1) {
    return (plotLeft + plotRight) / 2
  }

  return plotLeft + (index / (total - 1)) * (plotRight - plotLeft)
}

export function AdaptiveDriftChart({ adaptive, poisonAttemptId = null }: AdaptiveDriftChartProps) {
  const { steps } = adaptive
  if (steps.length === 0) {
    return null
  }

  const thresholdPoints = steps
    .map((step, index) => `${xOf(index, steps.length)},${yOf(step.threshold_before)}`)
    .join(' ')

  const scoredPoints = steps
    .map((step, index) =>
      step.new_score === null ? null : `${xOf(index, steps.length)},${yOf(step.new_score)}`,
    )
    .filter((point): point is string => point !== null)
    .join(' ')

  const firstDay = formatDay(steps[0].created_at)
  const lastDay = formatDay(steps[steps.length - 1].created_at)

  return (
    <Card aria-labelledby="lab-drift">
      <div className={labStyles.cardHead}>
        <h2 id="lab-drift" className={labStyles.heading}>
          Score and threshold drift
        </h2>
        <p className={labStyles.status}>
          {adaptive.learned_count} learned, threshold {adaptive.initial_threshold.toFixed(2)} to{' '}
          {adaptive.final_threshold.toFixed(2)}
        </p>
      </div>

      <figure className={styles.figure}>
        <svg
          viewBox={`0 0 ${width} ${plotBottom + 28}`}
          className={styles.svg}
          role="img"
          aria-label={`Threshold moved from ${adaptive.initial_threshold.toFixed(2)} to ${adaptive.final_threshold.toFixed(2)} across ${steps.length} checks (${adaptive.learned_count} learned).`}
        >
          {ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={plotLeft}
                x2={plotRight}
                y1={yOf(tick)}
                y2={yOf(tick)}
                className={tick === 0 ? styles.axis : styles.grid}
              />
              <text x={plotLeft - 8} y={yOf(tick) + 4} className={styles.yLabel}>
                {tick.toFixed(2)}
              </text>
            </g>
          ))}

          {steps.length === 1 ? (
            <line
              x1={plotLeft}
              x2={plotRight}
              y1={yOf(steps[0].threshold_before)}
              y2={yOf(steps[0].threshold_before)}
              className={styles.thresholdLine}
            />
          ) : (
            <polyline points={thresholdPoints} className={styles.thresholdLine} />
          )}

          {scoredPoints.includes(' ') && <polyline points={scoredPoints} className={styles.scoreLine} />}

          {steps.map((step, index) => {
            if (step.new_score === null) {
              return null
            }

            const cx = xOf(index, steps.length)
            const cy = yOf(step.new_score)
            const isPoisoned = step.attempt_id === poisonAttemptId
            const pointClass = isPoisoned
              ? styles.poisoned
              : step.learned
                ? styles.learned
                : styles.notLearned
            return <circle key={step.attempt_id} cx={cx} cy={cy} r={4.5} className={pointClass} />
          })}

          <text x={plotLeft} y={plotBottom + 18} className={styles.xStart}>
            Check 1 ({firstDay})
          </text>
          {steps.length > 1 && (
            <text x={plotRight} y={plotBottom + 18} className={styles.xEnd}>
              Check {steps.length} ({lastDay})
            </text>
          )}
        </svg>

        <figcaption className={styles.legend}>
          <span className={styles.key}>
            <svg width="20" height="12" aria-hidden="true">
              <line x1="2" x2="18" y1="6" y2="6" className={styles.scoreLine} />
            </svg>
            Replayed score
          </span>
          <span className={styles.key}>
            <svg width="20" height="12" aria-hidden="true">
              <line x1="2" x2="18" y1="6" y2="6" className={styles.thresholdLine} />
            </svg>
            Threshold
          </span>
          <span className={styles.key}>
            <svg width="16" height="16" aria-hidden="true">
              <circle cx="8" cy="8" r="4.5" className={styles.learned} />
            </svg>
            Learned
          </span>
          <span className={styles.key}>
            <svg width="16" height="16" aria-hidden="true">
              <circle cx="8" cy="8" r="4.5" className={styles.notLearned} />
            </svg>
            Not learned
          </span>
          {poisonAttemptId !== null && (
            <span className={styles.key}>
              <svg width="16" height="16" aria-hidden="true">
                <circle cx="8" cy="8" r="4.5" className={styles.poisoned} />
              </svg>
              Poisoned
            </span>
          )}
        </figcaption>
      </figure>
    </Card>
  )
}
