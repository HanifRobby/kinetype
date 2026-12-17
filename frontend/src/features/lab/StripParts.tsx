import styles from './ScoreStrip.module.css'
import { plotLeft, plotRight, ticks, xOf } from './stripLayout'

type DotProps = {
  x: number
  y: number
  accepted: boolean
  changed: boolean
  title?: string
}

export function Dot({ x, y, accepted, changed, title }: DotProps) {
  return (
    <g>
      {title && <title>{title}</title>}
      {changed && <circle cx={x} cy={y} r={9} className={styles.ring} />}
      <circle cx={x} cy={y} r={5} className={accepted ? styles.accepted : styles.rejected} />
    </g>
  )
}

type LegendKeyProps = {
  accepted: boolean
  changed: boolean
  label: string
}

export function LegendKey({ accepted, changed, label }: LegendKeyProps) {
  return (
    <span className={styles.key}>
      <svg width="20" height="20" aria-hidden="true">
        <Dot x={10} y={10} accepted={accepted} changed={changed} />
      </svg>
      {label}
    </span>
  )
}

type ThresholdMarkProps = {
  value: number
  y: number
  label: string
}

export function ThresholdMark({ value, y, label }: ThresholdMarkProps) {
  return (
    <g>
      <line x1={xOf(value)} x2={xOf(value)} y1={y - 18} y2={y + 18} className={styles.threshold} />
      <text x={xOf(value)} y={y - 24} className={styles.thresholdLabel}>
        {label} {value.toFixed(2)}
      </text>
    </g>
  )
}

type RowProps = {
  y: number
  label: string
}

export function Row({ y, label }: RowProps) {
  return (
    <g>
      <text x={0} y={y + 4} className={styles.rowLabel}>
        {label}
      </text>
      <line x1={plotLeft} x2={plotRight} y1={y} y2={y} className={styles.rail} />
    </g>
  )
}

export function Axis({ y }: { y: number }) {
  return (
    <g>
      <line x1={plotLeft} x2={plotRight} y1={y} y2={y} className={styles.axis} />
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={xOf(tick)} x2={xOf(tick)} y1={y} y2={y + 4} className={styles.axis} />
          <text x={xOf(tick)} y={y + 18} className={styles.tickLabel}>
            {tick.toFixed(2)}
          </text>
        </g>
      ))}
    </g>
  )
}
