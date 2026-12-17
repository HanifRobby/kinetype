import { useId, useState, type KeyboardEvent } from 'react'
import type { HistogramBin } from '../../shared/api/types'
import { niceTickStep, ticksFor } from './chartScale'
import styles from './IntervalHistogram.module.css'

type IntervalHistogramProps = {
  title: string
  bins: HistogramBin[]
  domainMs: [number, number]
  stepMs: number | null
}

const width = 1000
const height = 140
const axisHeight = 20
const topRoom = 8
const minimumStepGapPx = 3
const minimumHitWidth = 6
const tickLabelRoom = 24

function intervalsText(count: number) {
  return count === 1 ? '1 interval' : `${count} intervals`
}

export function IntervalHistogram({ title, bins, domainMs, stepMs }: IntervalHistogramProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const helpId = useId()
  const [startMs, endMs] = domainMs
  const pixelsPerMs = width / Math.max(1, endMs - startMs)
  const plotHeight = height - axisHeight - topRoom
  const maxCount = Math.max(1, ...bins.map((bin) => bin.count))
  const xOf = (ms: number) => (ms - startMs) * pixelsPerMs
  const showSteps = stepMs !== null && stepMs * pixelsPerMs >= minimumStepGapPx
  const stepLines = showSteps ? ticksFor(startMs, endMs, stepMs) : []
  const total = bins.reduce((sum, bin) => sum + bin.count, 0)
  const tickMs = ticksFor(startMs, endMs, niceTickStep(pixelsPerMs)).filter(
    (ms) => xOf(ms) >= tickLabelRoom && xOf(ms) <= width - tickLabelRoom,
  )
  const active = activeIndex === null ? null : bins[activeIndex]

  function moveActive(event: KeyboardEvent<SVGSVGElement>) {
    const moves: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 }
    const move = moves[event.key]
    if (move === undefined || bins.length === 0) {
      return
    }

    event.preventDefault()
    setActiveIndex((index) =>
      Math.min(bins.length - 1, Math.max(0, index === null ? 0 : index + move)),
    )
  }

  return (
    <figure className={styles.figure}>
      <figcaption className={styles.caption}>
        {title}
        <span className={styles.count} aria-live="polite">
          {active
            ? `${active.start_ms} to ${active.start_ms + 1} ms: ${intervalsText(active.count)}`
            : `${intervalsText(total)}, point at a bar or use the arrow keys`}
        </span>
      </figcaption>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className={styles.chart}
        tabIndex={0}
        role="group"
        aria-describedby={helpId}
        aria-label={`${title}: ${intervalsText(total)} in 1 ms bins`}
        onKeyDown={moveActive}
        onMouseLeave={() => setActiveIndex(null)}
        onBlur={() => setActiveIndex(null)}
      >
        {stepLines.map((ms) => (
          <line
            key={ms}
            x1={xOf(ms)}
            x2={xOf(ms)}
            y1={topRoom}
            y2={height - axisHeight}
            className={styles.step}
          />
        ))}

        {bins.map((bin, index) => {
          const barHeight = (bin.count / maxCount) * plotHeight
          const x = xOf(bin.start_ms)
          const hitWidth = Math.max(minimumHitWidth, pixelsPerMs)
          return (
            <g key={bin.start_ms} onMouseEnter={() => setActiveIndex(index)}>
              <rect
                x={x - (hitWidth - pixelsPerMs) / 2}
                y={topRoom}
                width={hitWidth}
                height={plotHeight}
                className={styles.hit}
              />
              <rect
                x={x}
                y={height - axisHeight - barHeight}
                width={Math.max(1.5, pixelsPerMs)}
                height={barHeight}
                className={index === activeIndex ? `${styles.bar} ${styles.active}` : styles.bar}
              />
            </g>
          )
        })}

        <line
          x1={0}
          x2={width}
          y1={height - axisHeight}
          y2={height - axisHeight}
          className={styles.axis}
        />
        {tickMs.map((ms) => (
          <text key={ms} x={xOf(ms)} y={height - 4} textAnchor="middle" className={styles.tick}>
            {ms} ms
          </text>
        ))}
      </svg>
      <p id={helpId} className={styles.help}>
        Use the left and right arrow keys to read each bar.
      </p>
    </figure>
  )
}
