import type { AttemptReplay } from '../../shared/api/types'
import { attemptLabelDisplay } from '../../shared/format/attemptLabelDisplay'
import { Card } from '../../shared/ui/Card'
import styles from './SomeoneElseComparison.module.css'
import labStyles from './LabPage.module.css'
import stripStyles from './ScoreStrip.module.css'
import { Axis, Dot, Row, ThresholdMark } from './StripParts'
import { jitter, stripWidth, xOf as stripXOf } from './stripLayout'

type SomeoneElseComparisonProps = {
  ownerAttempts: AttemptReplay[]
  someoneElseAttempts: AttemptReplay[]
  threshold: number
}

const plotLeft = 112
const plotRight = 616
const ownerRowY = 44
const someoneElseRowY = 92
const axisY = 124
function formatScore(score: number | null) {
  return score === null ? 'no score' : score.toFixed(2)
}

function passCount(attempts: AttemptReplay[]) {
  const passed = attempts.filter((attempt) => attempt.new_accepted === true).length
  return `${passed} of ${attempts.length} (${Math.round((passed / attempts.length) * 100)}%)`
}

type ScorePointsProps = {
  attempts: AttemptReplay[]
  y: number
  label: string
  dotClass: string
}

function ScorePoints({ attempts, y, label, dotClass }: ScorePointsProps) {
  const dotClassNames = { ring: dotClass, accepted: dotClass, rejected: dotClass }
  const xOf = (score: number) => stripXOf(score, plotLeft, plotRight)
  return (
    <>
      {attempts.map(
        (attempt, index) =>
          attempt.new_score !== null && (
            <g key={attempt.id}>
              <circle
                cx={xOf(attempt.new_score)}
                cy={y + jitter(index, 3)}
                r={10}
                fill="transparent"
              />
              <Dot
                x={xOf(attempt.new_score)}
                y={y + jitter(index, 3)}
                accepted
                changed={false}
                classNames={dotClassNames}
                title={`${label}: ${attempt.new_score.toFixed(2)}, ${
                  attempt.new_accepted ? 'passes' : 'does not pass'
                }`}
              />
            </g>
          ),
      )}
    </>
  )
}

export function SomeoneElseComparison({
  ownerAttempts,
  someoneElseAttempts,
  threshold,
}: SomeoneElseComparisonProps) {
  const ownerDisplay = attemptLabelDisplay.owner
  const someoneElseDisplay = attemptLabelDisplay.someone_else
  const xOf = (score: number) => stripXOf(score, plotLeft, plotRight)
  const ownerScores = ownerAttempts.map((attempt) => formatScore(attempt.new_score)).join(', ')
  const unscored = [...ownerAttempts, ...someoneElseAttempts].filter(
    (attempt) => attempt.new_score === null,
  ).length
  const someoneElseScores = someoneElseAttempts
    .map((attempt) => formatScore(attempt.new_score))
    .join(', ')

  return (
    <Card aria-labelledby="lab-someone-else">
      <h2 id="lab-someone-else" className={styles.heading}>
        {ownerDisplay.name} and {someoneElseDisplay.name.toLowerCase()}
      </h2>

      <div className={labStyles.stats}>
        <div className={labStyles.stat}>
          <span className={labStyles.statLabel}>{ownerDisplay.passingChecks}</span>
          <span className={labStyles.statValue}>{passCount(ownerAttempts)}</span>
        </div>
        <div className={labStyles.stat}>
          <span className={labStyles.statLabel}>{someoneElseDisplay.passingChecks}</span>
          <span className={labStyles.statValue}>{passCount(someoneElseAttempts)}</span>
        </div>
      </div>

      <figure className={stripStyles.figure}>
        <svg
          viewBox={`0 0 ${stripWidth} ${axisY + 24}`}
          className={stripStyles.svg}
          role="img"
          aria-label={`Lab scores against the threshold ${threshold.toFixed(2)}. ${ownerDisplay.ariaChecks}: ${ownerScores}. ${someoneElseDisplay.ariaChecks}: ${someoneElseScores}.`}
        >
          <Row y={ownerRowY} label={ownerDisplay.name} plotLeft={plotLeft} plotRight={plotRight} />
          <ScorePoints
            attempts={ownerAttempts}
            y={ownerRowY}
            label={ownerDisplay.name}
            dotClass={stripStyles.owner}
          />
          <Row
            y={someoneElseRowY}
            label={someoneElseDisplay.name}
            plotLeft={plotLeft}
            plotRight={plotRight}
          />
          <ScorePoints
            attempts={someoneElseAttempts}
            y={someoneElseRowY}
            label={someoneElseDisplay.name}
            dotClass={stripStyles.someoneElse}
          />

          <ThresholdMark
            value={threshold}
            label="Threshold"
            xOf={xOf}
            lineStart={ownerRowY - 20}
            lineEnd={someoneElseRowY + 16}
            labelY={ownerRowY - 26}
          />
          <Axis y={axisY} xOf={xOf} plotLeft={plotLeft} plotRight={plotRight} />
        </svg>

        <figcaption className={stripStyles.legend}>
          <span className={stripStyles.key}>
            <svg width="20" height="20" aria-hidden="true">
              <circle cx={10} cy={10} r={5} className={stripStyles.owner} />
            </svg>
            {ownerDisplay.name}
          </span>
          <span className={stripStyles.key}>
            <svg width="20" height="20" aria-hidden="true">
              <circle cx={10} cy={10} r={5} className={stripStyles.someoneElse} />
            </svg>
            {someoneElseDisplay.name}
          </span>
          <span>A check passes when its lab score reaches the threshold.</span>
        </figcaption>
      </figure>

      {unscored > 0 && (
        <p className={styles.help}>
          {unscored} {unscored === 1 ? 'check gets' : 'checks get'} no score with these settings, so{' '}
          {unscored === 1 ? 'it counts' : 'they count'} as not passing.
        </p>
      )}

      <p className={styles.explain}>
        A few attempts from a few people are anecdotes, not a measured error rate. They show how
        close another rhythm can get, not how often the verifier gets it wrong.
      </p>
    </Card>
  )
}
