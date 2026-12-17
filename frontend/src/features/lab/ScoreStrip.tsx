import type { AttemptReplay, ThresholdReplay } from '../../shared/api/types'
import styles from './ScoreStrip.module.css'

type ScoreStripProps = {
  attempts: AttemptReplay[]
  threshold: ThresholdReplay
}

const width = 640
const plotLeft = 72
const plotRight = 616
const rowGap = 84
const defaultRowY = 40
const labRowY = defaultRowY + rowGap
const axisY = labRowY + 40
const ticks = [0, 0.25, 0.5, 0.75, 1]

function xOf(score: number) {
  return plotLeft + score * (plotRight - plotLeft)
}

function jitter(index: number) {
  return ((index % 5) - 2) * 4
}

type DotProps = {
  x: number
  y: number
  accepted: boolean
  changed: boolean
}

function Dot({ x, y, accepted, changed }: DotProps) {
  return (
    <g>
      {changed && <circle cx={x} cy={y} r={9} className={styles.ring} />}
      <circle cx={x} cy={y} r={5} className={accepted ? styles.accepted : styles.rejected} />
    </g>
  )
}

type ThresholdMarkProps = {
  value: number
  y: number
  label: string
}

function ThresholdMark({ value, y, label }: ThresholdMarkProps) {
  return (
    <g>
      <line x1={xOf(value)} x2={xOf(value)} y1={y - 18} y2={y + 18} className={styles.threshold} />
      <text x={xOf(value)} y={y - 24} className={styles.thresholdLabel}>
        {label} {value.toFixed(2)}
      </text>
    </g>
  )
}

export function ScoreStrip({ attempts, threshold }: ScoreStripProps) {
  const changedCount = attempts.filter((attempt) => attempt.changed).length

  return (
    <figure className={styles.figure}>
      <svg
        viewBox={`0 0 ${width} ${axisY + 24}`}
        className={styles.svg}
        role="img"
        aria-label={`Scores of ${attempts.length} checks. Default threshold ${threshold.default_value.toFixed(2)}, lab threshold ${threshold.value.toFixed(2)}. ${changedCount} decisions change.`}
      >
        <text x={0} y={defaultRowY + 4} className={styles.rowLabel}>
          Default
        </text>
        <text x={0} y={labRowY + 4} className={styles.rowLabel}>
          Lab
        </text>

        <line
          x1={plotLeft}
          x2={plotRight}
          y1={defaultRowY}
          y2={defaultRowY}
          className={styles.rail}
        />
        <line x1={plotLeft} x2={plotRight} y1={labRowY} y2={labRowY} className={styles.rail} />

        {attempts.map(
          (attempt, index) =>
            attempt.new_score !== null && (
              <line
                key={attempt.id}
                x1={xOf(attempt.original_score)}
                y1={defaultRowY + jitter(index)}
                x2={xOf(attempt.new_score)}
                y2={labRowY + jitter(index)}
                className={attempt.changed ? styles.linkChanged : styles.link}
              />
            ),
        )}

        <ThresholdMark value={threshold.default_value} y={defaultRowY} label="Threshold" />
        <ThresholdMark value={threshold.value} y={labRowY} label="Threshold" />

        {attempts.map((attempt, index) => (
          <g key={attempt.id}>
            <Dot
              x={xOf(attempt.original_score)}
              y={defaultRowY + jitter(index)}
              accepted={attempt.original_accepted}
              changed={attempt.changed}
            />
            {attempt.new_score !== null && (
              <Dot
                x={xOf(attempt.new_score)}
                y={labRowY + jitter(index)}
                accepted={attempt.new_accepted === true}
                changed={attempt.changed}
              />
            )}
          </g>
        ))}

        <line x1={plotLeft} x2={plotRight} y1={axisY} y2={axisY} className={styles.axis} />
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={xOf(tick)} x2={xOf(tick)} y1={axisY} y2={axisY + 4} className={styles.axis} />
            <text x={xOf(tick)} y={axisY + 18} className={styles.tickLabel}>
              {tick.toFixed(2)}
            </text>
          </g>
        ))}
      </svg>

      <figcaption className={styles.legend}>
        <span className={styles.key}>
          <svg width="12" height="12" aria-hidden="true">
            <circle cx="6" cy="6" r="5" className={styles.accepted} />
          </svg>
          Verified
        </span>
        <span className={styles.key}>
          <svg width="12" height="12" aria-hidden="true">
            <circle cx="6" cy="6" r="4.5" className={styles.rejected} />
          </svg>
          Not verified
        </span>
        <span className={styles.key}>
          <svg width="20" height="20" aria-hidden="true">
            <circle cx="10" cy="10" r="8.5" className={styles.ring} />
            <circle cx="10" cy="10" r="4.5" className={styles.rejected} />
          </svg>
          Decision changed
        </span>
        <span>A line joins each check’s default score to its lab score.</span>
      </figcaption>
    </figure>
  )
}
