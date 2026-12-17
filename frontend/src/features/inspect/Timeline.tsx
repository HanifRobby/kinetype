import { useLayoutEffect, useRef, useState } from 'react'
import type { InspectedEvent, Overlap } from '../../shared/api/types'
import { keyLabel, niceTickStep, ticksFor } from './chartScale'
import styles from './Timeline.module.css'

type TimelineProps = {
  events: InspectedEvent[]
  overlaps: Overlap[]
}

const rowHeight = 11
const barHeight = 8
const axisHeight = 24
const labelRoom = 72
const fallbackWidth = 1000
const minimumBarWidth = 2

function formatMs(value: number) {
  return `${value.toFixed(1)} ms`
}

function overlapSegments(overlaps: Overlap[], events: InspectedEvent[]) {
  const segments = new Map<number, [number, number][]>()
  for (const overlap of overlaps) {
    const start = events[overlap.second_index].down
    const segment: [number, number] = [start, start + overlap.overlap_ms]
    for (const index of [overlap.first_index, overlap.second_index]) {
      segments.set(index, [...(segments.get(index) ?? []), segment])
    }
  }
  return segments
}

function readout(event: InspectedEvent, index: number, overlaps: Overlap[]) {
  const parts = [
    `Key ${index + 1}: ${keyLabel(event.key)} (${event.code})`,
    `down ${formatMs(event.down)}`,
    `up ${formatMs(event.up)}`,
    `held ${formatMs(event.hold_ms)}`,
  ]
  const overlap = overlaps.find((item) => item.first_index === index)
  if (overlap) {
    parts.push(`next key went down ${formatMs(overlap.overlap_ms)} before this one went up`)
  }
  if (event.verifier_skips) {
    parts.push('the verifier uses no pair with this key')
  }
  return parts.join(', ')
}

export function Timeline({ events, overlaps }: TimelineProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [viewWidth, setViewWidth] = useState(fallbackWidth)
  const [zoom, setZoom] = useState(1)
  const [activeIndex, setActiveIndex] = useState<number | null>(null)

  useLayoutEffect(() => {
    setViewWidth(scrollRef.current?.clientWidth || fallbackWidth)
  }, [])

  const endMs = Math.max(1, ...events.map((event) => event.up))
  const pixelsPerMs = ((viewWidth - labelRoom) / endMs) * zoom
  const width = endMs * pixelsPerMs + labelRoom
  const height = axisHeight + events.length * rowHeight
  const segments = overlapSegments(overlaps, events)
  const ticks = ticksFor(0, endMs, niceTickStep(pixelsPerMs))
  const active = activeIndex === null ? null : events[activeIndex]

  return (
    <div className={styles.timeline}>
      <div className={styles.controls}>
        <label className={styles.zoom}>
          Zoom
          <input
            type="range"
            min={1}
            max={20}
            step={0.5}
            value={zoom}
            onChange={(event) => setZoom(Number(event.target.value))}
          />
          <span className={styles.zoomValue}>{zoom}×</span>
        </label>

        <ul className={styles.legend}>
          <li>
            <span className={`${styles.swatch} ${styles.swatchKey}`} />
            Key held
          </li>
          <li>
            <span className={`${styles.swatch} ${styles.swatchOverlap}`} />
            Overlap with the next or previous key
          </li>
          <li>
            <span className={`${styles.swatch} ${styles.swatchSkipped}`} />
            Key in no pair the verifier uses
          </li>
        </ul>
      </div>

      <p className={styles.readout} aria-live="polite">
        {active && activeIndex !== null
          ? readout(active, activeIndex, overlaps)
          : 'Point at or tab to a bar to read its exact times.'}
      </p>

      <div ref={scrollRef} className={styles.scroll}>
        <svg
          width={width}
          height={height}
          role="group"
          aria-label="Key press timeline"
          className={styles.chart}
        >
          {ticks.map((tick) => {
            const x = tick * pixelsPerMs
            return (
              <g key={tick} aria-hidden="true">
                <line x1={x} x2={x} y1={axisHeight - 4} y2={height} className={styles.gridLine} />
                <text x={x + 3} y={axisHeight - 10} className={styles.tick}>
                  {tick} ms
                </text>
              </g>
            )
          })}

          {events.map((event, index) => {
            const x = event.down * pixelsPerMs
            const barWidth = Math.max(minimumBarWidth, event.hold_ms * pixelsPerMs)
            const y = axisHeight + index * rowHeight + (rowHeight - barHeight) / 2
            const isActive = index === activeIndex

            return (
              <g
                key={index}
                tabIndex={0}
                role="img"
                aria-label={readout(event, index, overlaps)}
                className={isActive ? `${styles.bar} ${styles.active}` : styles.bar}
                onMouseEnter={() => setActiveIndex(index)}
                onFocus={() => setActiveIndex(index)}
              >
                <rect
                  x={x}
                  y={y}
                  width={barWidth}
                  height={barHeight}
                  rx={2}
                  className={event.verifier_skips ? styles.skipped : styles.key}
                />
                {(segments.get(index) ?? []).map(([start, end]) => (
                  <rect
                    key={start}
                    x={start * pixelsPerMs}
                    y={y}
                    width={Math.max(minimumBarWidth, (end - start) * pixelsPerMs)}
                    height={barHeight}
                    className={styles.overlap}
                  />
                ))}
                <text x={x + barWidth + 4} y={y + barHeight - 1} className={styles.label}>
                  {keyLabel(event.key)}
                </text>
              </g>
            )
          })}
        </svg>
      </div>
    </div>
  )
}
