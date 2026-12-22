import { useState } from 'react'
import type { AttemptSummary } from '../../shared/api/types'
import { formatDateTime, formatDay } from '../../shared/format/formatDate'
import styles from './ScoreTrend.module.css'

const width = 1000
const height = 200
const plot = { left: 40, right: 56, top: 12, bottom: 28 }
const plotWidth = width - plot.left - plot.right
const plotHeight = height - plot.top - plot.bottom
const markRadius = 5
const scoreTicks = [0, 0.5, 1]

type ScoreTrendProps = {
  points: AttemptSummary[]
  threshold: number
  activeTag: string | null
  selectedId: number | undefined
  onSelect: (attemptId: number) => void
}

function yOf(score: number) {
  return plot.top + (1 - Math.min(Math.max(score, 0), 1)) * plotHeight
}

function xScale(points: AttemptSummary[]) {
  const times = points.map((point) => Date.parse(point.created_at))
  const first = Math.min(...times)
  const span = Math.max(...times) - first
  return (createdAt: string) =>
    plot.left + (span === 0 ? plotWidth / 2 : ((Date.parse(createdAt) - first) / span) * plotWidth)
}

function resultLabel(point: AttemptSummary) {
  return point.accepted ? 'Verified' : 'Not verified'
}

function Mark({ accepted, x, y }: { accepted: boolean; x: number; y: number }) {
  if (accepted) {
    return <circle cx={x} cy={y} r={markRadius} className={styles.verified} />
  }

  const size = markRadius + 1
  return (
    <path
      d={`M${x} ${y - size}L${x + size} ${y + size * 0.75}L${x - size} ${y + size * 0.75}Z`}
      className={styles.rejected}
    />
  )
}

export function ScoreTrend({
  points,
  threshold,
  activeTag,
  selectedId,
  onSelect,
}: ScoreTrendProps) {
  const [focusedId, setFocusedId] = useState<number | null>(null)
  const xOf = xScale(points)
  const thresholdY = yOf(threshold)

  return (
    <section className={styles.trend} aria-labelledby="score-trend-heading">
      <div className={styles.heading}>
        <h2 id="score-trend-heading">Score over time</h2>

        <ul className={styles.legend} aria-hidden="true">
          <li>
            <svg width="12" height="12" viewBox="0 0 12 12">
              <circle cx="6" cy="6" r="5" className={styles.verified} />
            </svg>
            Verified
          </li>
          <li>
            <svg width="12" height="12" viewBox="0 0 12 12">
              <path d="M6 0L12 10.5L0 10.5Z" className={styles.rejected} />
            </svg>
            Not verified
          </li>
          <li>
            <svg width="16" height="12" viewBox="0 0 16 12">
              <line x1="0" y1="6" x2="16" y2="6" className={styles.threshold} />
            </svg>
            Threshold
          </li>
          {activeTag && (
            <li>
              <svg width="12" height="12" viewBox="0 0 12 12">
                <circle cx="6" cy="6" r="5" className={styles.tagRing} />
              </svg>
              Tagged {activeTag}
            </li>
          )}
        </ul>
      </div>

      <svg
        className={styles.chart}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Score of each check over time. The table after the chart lists the same checks."
      >
        {scoreTicks.map((tick) => (
          <g key={tick}>
            <line
              x1={plot.left}
              x2={width - plot.right}
              y1={yOf(tick)}
              y2={yOf(tick)}
              className={tick === 0 ? styles.axis : styles.grid}
            />
            <text x={plot.left - 8} y={yOf(tick)} className={styles.scoreLabel}>
              {tick.toFixed(1)}
            </text>
          </g>
        ))}

        <line
          x1={plot.left}
          x2={width - plot.right}
          y1={thresholdY}
          y2={thresholdY}
          className={styles.threshold}
        />
        <text x={width - plot.right + 22} y={thresholdY} className={styles.thresholdLabel}>
          {threshold.toFixed(2)}
        </text>

        <text x={plot.left} y={height - 6} className={styles.dateLabel}>
          {formatDay(points[0].created_at)}
        </text>
        <text x={width - plot.right} y={height - 6} className={styles.lastDateLabel}>
          {formatDay(points[points.length - 1].created_at)}
        </text>

        {points.map((point) => {
          const x = xOf(point.created_at)
          const y = yOf(point.score)
          const tagged = activeTag !== null && point.tags.includes(activeTag)
          const dimmed = activeTag !== null && !tagged
          return (
            <g
              key={point.id}
              className={dimmed ? styles.dimmed : undefined}
              onClick={() => onSelect(point.id)}
            >
              <title>
                {`${formatDateTime(point.created_at)}, score ${point.score.toFixed(2)}, ${resultLabel(point)}`}
              </title>
              {tagged && <circle cx={x} cy={y} r={markRadius + 4} className={styles.tagRing} />}
              {point.id === selectedId && (
                <circle cx={x} cy={y} r={markRadius + 7} className={styles.selectedRing} />
              )}
              {point.id === focusedId && (
                <circle cx={x} cy={y} r={markRadius + 10} className={styles.focusRing} />
              )}
              <Mark accepted={point.accepted} x={x} y={y} />
              <circle cx={x} cy={y} r={12} className={styles.hitArea} />
            </g>
          )
        })}
      </svg>

      <div className={styles.visuallyHidden}>
        <table>
          <caption>Score of each check over time</caption>
          <thead>
            <tr>
              <th scope="col">Check</th>
              <th scope="col">Score</th>
              <th scope="col">Result</th>
              <th scope="col">Tags</th>
            </tr>
          </thead>
          <tbody>
            {points.map((point) => (
              <tr key={point.id}>
                <td>
                  <button
                    type="button"
                    aria-current={point.id === selectedId ? 'true' : undefined}
                    onClick={() => onSelect(point.id)}
                    onFocus={() => setFocusedId(point.id)}
                    onBlur={() => setFocusedId(null)}
                  >
                    Show check from {formatDateTime(point.created_at)}
                  </button>
                </td>
                <td>{point.score.toFixed(2)}</td>
                <td>{resultLabel(point)}</td>
                <td>{point.tags.join(', ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
