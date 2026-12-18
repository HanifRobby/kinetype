import type { AttemptReplay, ThresholdReplay } from '../../shared/api/types'
import styles from './ScoreStrip.module.css'
import { Axis, Dot, LegendKey, Row, ThresholdMark } from './StripParts'
import { jitter, stripWidth, xOf } from './stripLayout'

type ScoreStripProps = {
  attempts: AttemptReplay[]
  threshold: ThresholdReplay
}

const rowGap = 84
const defaultRowY = 40
const labRowY = defaultRowY + rowGap
const axisY = labRowY + 40
const dotClassNames = {
  ring: styles.ring,
  accepted: styles.accepted,
  rejected: styles.rejected,
}

export function ScoreStrip({ attempts, threshold }: ScoreStripProps) {
  const changedCount = attempts.filter((attempt) => attempt.changed).length

  return (
    <figure className={styles.figure}>
      <svg
        viewBox={`0 0 ${stripWidth} ${axisY + 24}`}
        className={styles.svg}
        role="img"
        aria-label={`Scores of ${attempts.length} checks. Default threshold ${threshold.default_value.toFixed(2)}, lab threshold ${threshold.value.toFixed(2)}. ${changedCount} decisions change.`}
      >
        <Row
          y={defaultRowY}
          label="Default"
          labelClassName={styles.rowLabel}
          railClassName={styles.rail}
        />
        <Row y={labRowY} label="Lab" labelClassName={styles.rowLabel} railClassName={styles.rail} />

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

        <ThresholdMark
          value={threshold.default_value}
          label="Threshold"
          lineStart={defaultRowY - 18}
          lineEnd={defaultRowY + 18}
          labelY={defaultRowY - 24}
          lineClassName={styles.threshold}
          labelClassName={styles.thresholdLabel}
        />
        <ThresholdMark
          value={threshold.value}
          label="Threshold"
          lineStart={labRowY - 18}
          lineEnd={labRowY + 18}
          labelY={labRowY - 24}
          lineClassName={styles.threshold}
          labelClassName={styles.thresholdLabel}
        />

        {attempts.map((attempt, index) => (
          <g key={attempt.id}>
            <Dot
              x={xOf(attempt.original_score)}
              y={defaultRowY + jitter(index)}
              accepted={attempt.original_accepted}
              changed={attempt.changed}
              classNames={dotClassNames}
            />
            {attempt.new_score !== null && (
              <Dot
                x={xOf(attempt.new_score)}
                y={labRowY + jitter(index)}
                accepted={attempt.new_accepted === true}
                changed={attempt.changed}
                classNames={dotClassNames}
              />
            )}
          </g>
        ))}

        <Axis y={axisY} axisClassName={styles.axis} tickLabelClassName={styles.tickLabel} />
      </svg>

      <figcaption className={styles.legend}>
        <LegendKey
          accepted
          changed={false}
          label="Verified"
          className={styles.key}
          dotClassNames={dotClassNames}
        />
        <LegendKey
          accepted={false}
          changed={false}
          label="Not verified"
          className={styles.key}
          dotClassNames={dotClassNames}
        />
        <LegendKey
          accepted={false}
          changed
          label="Decision changed"
          className={styles.key}
          dotClassNames={dotClassNames}
        />
        <span>A line joins each check’s default score to its lab score.</span>
      </figcaption>
    </figure>
  )
}
