import { useId } from 'react'
import type { PairComparisonView } from '../../shared/api/types'
import { Card } from '../../shared/ui/Card'
import styles from './BiggestDifferences.module.css'

type BiggestDifferencesProps = {
  pairs: PairComparisonView[]
  paceText?: string
  typist?: string
}

const shownPairs = 3
const scaleHeadroom = 1.1

export function BiggestDifferences({ pairs, paceText, typist = 'You' }: BiggestDifferencesProps) {
  const headingId = useId()
  const biggest = [...pairs]
    .sort((first, second) => second.distance - first.distance)
    .slice(0, shownPairs)
  const scaleMs =
    Math.max(1, ...biggest.map((pair) => Math.max(pair.you_ms, pair.usual_ms + pair.spread_ms))) *
    scaleHeadroom

  function position(ms: number) {
    return `${(Math.max(ms, 0) / scaleMs) * 100}%`
  }

  return (
    <Card>
      <div className={styles.heading}>
        <h2 id={headingId}>Biggest differences from your profile</h2>
        {paceText && <p className={styles.pace}>{paceText}</p>}
      </div>

      <ul className={styles.rows} aria-labelledby={headingId}>
        {biggest.map((pair) => (
          <li key={pair.pair_code} className={styles.row}>
            <span data-pair className={styles.pair}>
              {pair.label}
            </span>
            <div className={styles.track} aria-hidden="true">
              <div
                className={styles.band}
                style={{
                  left: position(pair.usual_ms - pair.spread_ms),
                  width: position(
                    pair.usual_ms + pair.spread_ms - Math.max(pair.usual_ms - pair.spread_ms, 0),
                  ),
                }}
              />
              <div
                className={styles.you}
                style={{ left: `calc(${position(pair.you_ms)} - 6px)` }}
              />
            </div>
            <span className={styles.timings}>
              <span className={styles.youText}>{Math.round(pair.you_ms)}</span> vs{' '}
              <span className={styles.usualText}>{Math.round(pair.usual_ms)}</span> ms
            </span>
          </li>
        ))}
      </ul>

      <div className={styles.legend}>
        <span className={styles.legendYou}>
          <span className={styles.dot} aria-hidden="true" />
          {typist}, this check
        </span>
        <span className={styles.legendUsual}>
          <span className={styles.swatch} aria-hidden="true" />
          Your usual range
        </span>
        <span className={styles.legendNote}>Pause between the two keys, in ms</span>
      </div>
    </Card>
  )
}
