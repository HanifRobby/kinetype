import type { LabReplay, MethodReplay } from '../../shared/api/types'
import { formatDateTime } from '../../shared/format/formatDate'
import { Card } from '../../shared/ui/Card'
import { Decision } from './ChangedDecisions'
import styles from './LabPage.module.css'
import { methodFields } from './methodFields'
import stripStyles from './ScoreStrip.module.css'
import { Axis, Dot, LegendKey, Row, ThresholdMark } from './StripParts'
import { jitter, stripWidth, xOf } from './stripLayout'

const firstRowY = 40
const rowGap = 72
const baselineLabel = methodFields.median_mad.label
const dotClassNames = {
  ring: stripStyles.ring,
  accepted: stripStyles.accepted,
  rejected: stripStyles.rejected,
}

function stripLabel(methods: MethodReplay[]) {
  const rows = methods.map(
    (method) =>
      `${methodFields[method.name].label} threshold ${method.threshold.value.toFixed(2)}, ${method.disagreements.length} checks differ from ${baselineLabel}.`,
  )
  return ['Scores of each method against its own threshold.', ...rows].join(' ')
}

function MethodStrips({ replay }: { replay: LabReplay }) {
  const axisY = firstRowY + (replay.methods.length - 1) * rowGap + 40
  const checkedAt = new Map(replay.attempts.map((attempt) => [attempt.id, attempt.created_at]))

  return (
    <figure className={stripStyles.figure}>
      <svg
        viewBox={`0 0 ${stripWidth} ${axisY + 24}`}
        className={stripStyles.svg}
        role="img"
        aria-label={stripLabel(replay.methods)}
      >
        {replay.methods.map((method, row) => {
          const y = firstRowY + row * rowGap

          return (
            <g key={method.name}>
              <Row
                y={y}
                label={methodFields[method.name].label}
                labelClassName={stripStyles.rowLabel}
                railClassName={stripStyles.rail}
              />
              <ThresholdMark
                value={method.threshold.value}
                lineStart={y - 18}
                lineEnd={y + 18}
                labelY={y - 24}
                label="Threshold"
                lineClassName={stripStyles.threshold}
                labelClassName={stripStyles.thresholdLabel}
              />
              {method.attempts.map(
                (attempt, index) =>
                  attempt.score !== null && (
                    <Dot
                      key={attempt.id}
                      x={xOf(attempt.score)}
                      y={y + jitter(index)}
                      accepted={attempt.accepted === true}
                      changed={method.disagreements.includes(attempt.id)}
                      classNames={dotClassNames}
                      title={`${formatDateTime(checkedAt.get(attempt.id) ?? '')}: ${attempt.score.toFixed(2)}, ${attempt.accepted ? 'verified' : 'not verified'}`}
                    />
                  ),
              )}
            </g>
          )
        })}

        <Axis
          y={axisY}
          axisClassName={stripStyles.axis}
          tickLabelClassName={stripStyles.tickLabel}
        />
      </svg>

      <figcaption className={stripStyles.legend}>
        <LegendKey
          accepted
          changed={false}
          label="Verified"
          className={stripStyles.key}
          dotClassNames={dotClassNames}
        />
        <LegendKey
          accepted={false}
          changed={false}
          label="Not verified"
          className={stripStyles.key}
          dotClassNames={dotClassNames}
        />
        <LegendKey
          accepted={false}
          changed
          label={`Decision differs from ${baselineLabel}`}
          className={stripStyles.key}
          dotClassNames={dotClassNames}
        />
        <span>Each row uses its own threshold. Checks with no score are left out of a row.</span>
      </figcaption>
    </figure>
  )
}

function Disagreements({ replay }: { replay: LabReplay }) {
  const disagreeing = new Set(replay.methods.flatMap((method) => method.disagreements))
  const rows = replay.attempts.filter((attempt) => disagreeing.has(attempt.id))

  if (replay.methods.length === 1) {
    return <p className={styles.muted}>Choose another method to compare with {baselineLabel}.</p>
  }

  if (rows.length === 0) {
    return <p className={styles.muted}>The methods agree on every check with these settings.</p>
  }

  return (
    <table className={styles.table} aria-labelledby="lab-disagree">
      <thead>
        <tr>
          <th>Check</th>
          {replay.methods.map((method) => (
            <th key={method.name}>{methodFields[method.name].label}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            <td>{formatDateTime(row.created_at)}</td>
            {replay.methods.map((method) => {
              const attempt = method.attempts.find((item) => item.id === row.id)

              return (
                <td key={method.name}>
                  <Decision score={attempt?.score ?? null} accepted={attempt?.accepted ?? null} />
                </td>
              )
            })}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function MethodComparison({ replay }: { replay: LabReplay }) {
  return (
    <Card aria-labelledby="lab-methods">
      <h2 id="lab-methods" className={styles.heading}>
        Methods side by side
      </h2>
      <MethodStrips replay={replay} />

      <h3 id="lab-disagree" className={styles.subheading}>
        Checks where the methods disagree
      </h3>
      <Disagreements replay={replay} />
    </Card>
  )
}
