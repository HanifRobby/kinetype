import {
  plotLeft as defaultPlotLeft,
  plotRight as defaultPlotRight,
  ticks,
  xOf as defaultXOf,
} from './stripLayout'
import styles from './ScoreStrip.module.css'

type DotClassNames = {
  ring: string
  accepted: string
  rejected: string
}

type DotProps = {
  x: number
  y: number
  accepted: boolean
  changed: boolean
  classNames: DotClassNames
  title?: string
}

export function Dot({ x, y, accepted, changed, classNames, title }: DotProps) {
  return (
    <g>
      {title && <title>{title}</title>}
      {changed && <circle cx={x} cy={y} r={9} className={classNames.ring} />}
      <circle
        cx={x}
        cy={y}
        r={5}
        className={accepted ? classNames.accepted : classNames.rejected}
      />
    </g>
  )
}

type LegendKeyProps = {
  accepted: boolean
  changed: boolean
  label: string
  className: string
  dotClassNames: DotClassNames
}

export function LegendKey({ accepted, changed, label, className, dotClassNames }: LegendKeyProps) {
  return (
    <span className={className}>
      <svg width="20" height="20" aria-hidden="true">
        <Dot x={10} y={10} accepted={accepted} changed={changed} classNames={dotClassNames} />
      </svg>
      {label}
    </span>
  )
}

type ThresholdMarkProps = {
  value: number
  label: string
  lineStart: number
  lineEnd: number
  labelY: number
  xOf?: (value: number) => number
}

export function ThresholdMark({
  value,
  label,
  lineStart,
  lineEnd,
  labelY,
  xOf = defaultXOf,
}: ThresholdMarkProps) {
  return (
    <g>
      <line
        x1={xOf(value)}
        x2={xOf(value)}
        y1={lineStart}
        y2={lineEnd}
        className={styles.threshold}
      />
      <text x={xOf(value)} y={labelY} className={styles.thresholdLabel}>
        {label} {value.toFixed(2)}
      </text>
    </g>
  )
}

type RowProps = {
  y: number
  label: string
  plotLeft?: number
  plotRight?: number
}

export function Row({
  y,
  label,
  plotLeft = defaultPlotLeft,
  plotRight = defaultPlotRight,
}: RowProps) {
  return (
    <g>
      <text x={0} y={y + 4} className={styles.rowLabel}>
        {label}
      </text>
      <line x1={plotLeft} x2={plotRight} y1={y} y2={y} className={styles.rail} />
    </g>
  )
}

type AxisProps = {
  y: number
  plotLeft?: number
  plotRight?: number
  xOf?: (value: number) => number
}

export function Axis({
  y,
  plotLeft = defaultPlotLeft,
  plotRight = defaultPlotRight,
  xOf = defaultXOf,
}: AxisProps) {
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
