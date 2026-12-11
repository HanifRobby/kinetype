import { useState } from 'react'
import type { PairComparisonView } from '../../shared/api/types'
import styles from './PairTable.module.css'

type PairTableProps = {
  pairs: PairComparisonView[]
}

const collapsedRows = 8
const distanceScale = 3

function distanceWord(distance: number) {
  if (distance <= 1) {
    return 'normal'
  }

  return distance <= 2 ? 'a bit off' : 'far off'
}

export function PairTable({ pairs }: PairTableProps) {
  const [showAll, setShowAll] = useState(false)
  const sorted = [...pairs].sort((first, second) => second.distance - first.distance)
  const shown = showAll ? sorted : sorted.slice(0, collapsedRows)

  return (
    <>
      <div className={styles.scroll}>
        <table className={styles.table} aria-label="Key pairs in this check">
          <thead>
            <tr>
              <th>Pair</th>
              <th className={styles.number}>You</th>
              <th className={styles.number}>Usual</th>
              <th className={styles.number}>Spread</th>
              <th className={styles.distanceHead}>Distance</th>
            </tr>
          </thead>

          <tbody>
            {shown.map((pair) => {
              const off = pair.distance > 1

              return (
                <tr key={pair.pair_code}>
                  <td className={styles.mono}>{pair.label}</td>
                  <td className={`${styles.number} ${styles.you}`}>{Math.round(pair.you_ms)} ms</td>
                  <td className={`${styles.number} ${styles.usual}`}>
                    {Math.round(pair.usual_ms)} ms
                  </td>
                  <td className={`${styles.number} ${styles.spread}`}>
                    ±{Math.round(pair.spread_ms)}
                  </td>
                  <td>
                    <div className={styles.distance}>
                      <div className={styles.track} aria-hidden="true">
                        <div
                          className={off ? `${styles.fill} ${styles.off}` : styles.fill}
                          style={{
                            width: `${Math.min(pair.distance / distanceScale, 1) * 100}%`,
                          }}
                        />
                        <div className={styles.tick} />
                      </div>
                      <span className={styles.value}>{pair.distance.toFixed(1)}</span>
                      <span className={off ? `${styles.word} ${styles.offWord}` : styles.word}>
                        {distanceWord(pair.distance)}
                      </span>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <p className={styles.footnote}>
        Showing {shown.length} of {sorted.length} key pairs, largest distance first. The tick marks
        a distance of 1; pairs past it pull the score down.{' '}
        {sorted.length > collapsedRows && (
          <button type="button" className={styles.toggle} onClick={() => setShowAll(!showAll)}>
            {showAll ? 'Show fewer' : 'Show all'}
          </button>
        )}
      </p>
    </>
  )
}
