import {
  plotLeft as defaultPlotLeft,
  plotRight as defaultPlotRight,
  ticks,
  xOf as defaultXOf,
} from './stripLayout'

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
  lineClassName: string
  labelClassName: string
}

export function ThresholdMark({
  value,
  label,
  lineStart,
  lineEnd,
  labelY,
  xOf = defaultXOf,
  lineClassName,
  labelClassName,
}: ThresholdMarkProps) {
  return (
    <g>
      <line x1={xOf(value)} x2={xOf(value)} y1={lineStart} y2={lineEnd} className={lineClassName} />
      <text x={xOf(value)} y={labelY} className={labelClassName}>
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
  labelClassName: string
  railClassName: string
}

export function Row({
  y,
  label,
  plotLeft = defaultPlotLeft,
  plotRight = defaultPlotRight,
  labelClassName,
  railClassName,
}: RowProps) {
  return (
    <g>
      <text x={0} y={y + 4} className={labelClassName}>
        {label}
      </text>
      <line x1={plotLeft} x2={plotRight} y1={y} y2={y} className={railClassName} />
    </g>
  )
}

type AxisProps = {
  y: number
  plotLeft?: number
  plotRight?: number
  xOf?: (value: number) => number
  axisClassName: string
  tickLabelClassName: string
}

export function Axis({
  y,
  plotLeft = defaultPlotLeft,
  plotRight = defaultPlotRight,
  xOf = defaultXOf,
  axisClassName,
  tickLabelClassName,
}: AxisProps) {
  return (
    <g>
      <line x1={plotLeft} x2={plotRight} y1={y} y2={y} className={axisClassName} />
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={xOf(tick)} x2={xOf(tick)} y1={y} y2={y + 4} className={axisClassName} />
          <text x={xOf(tick)} y={y + 18} className={tickLabelClassName}>
            {tick.toFixed(2)}
          </text>
        </g>
      ))}
    </g>
  )
}
