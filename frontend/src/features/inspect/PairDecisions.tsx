import type { InspectedPair, PairStatus } from '../../shared/api/types'
import styles from './PairDecisions.module.css'

type PairDecisionsProps = {
  pairs: InspectedPair[]
  gapLimitMs: number
  usedText: string
}

const statusOrder: PairStatus[] = [
  'used',
  'not_in_profile',
  'too_few_shared_pairs',
  'excluded_key',
  'long_pause',
]

function statusText(status: PairStatus, gapLimitMs: number, usedText: string) {
  switch (status) {
    case 'used':
      return usedText
    case 'not_in_profile':
      return 'Not in your profile'
    case 'too_few_shared_pairs':
      return 'No score: too few shared pairs'
    case 'excluded_key':
      return 'Skipped: Backspace or modifier key'
    case 'long_pause':
      return `Skipped: pause over ${gapLimitMs} ms`
  }
}

export function PairDecisions({ pairs, gapLimitMs, usedText }: PairDecisionsProps) {
  const notUsed = pairs.filter((pair) => pair.status !== 'used')
  const shownStatuses = statusOrder.filter(
    (status) => status !== 'too_few_shared_pairs' || pairs.some((pair) => pair.status === status),
  )

  return (
    <div className={styles.decisions}>
      <ul className={styles.counts}>
        {shownStatuses.map((status) => (
          <li key={status}>
            <span className={styles.countValue}>
              {pairs.filter((pair) => pair.status === status).length}
            </span>
            {statusText(status, gapLimitMs, usedText)}
          </li>
        ))}
      </ul>

      {notUsed.length === 0 ? (
        <p className={styles.none}>Every key pair counts.</p>
      ) : (
        <div className={styles.scroll}>
          <table className={styles.table} aria-label="Key pairs the verifier did not use">
            <thead>
              <tr>
                <th>Keys</th>
                <th>Pair</th>
                <th className={styles.number}>Press to press</th>
                <th>Why not used</th>
              </tr>
            </thead>
            <tbody>
              {notUsed.map((pair) => (
                <tr key={pair.first_index}>
                  <td className={styles.mono}>
                    {pair.first_index + 1}–{pair.first_index + 2}
                  </td>
                  <td className={styles.mono}>{pair.label}</td>
                  <td className={`${styles.mono} ${styles.number}`}>
                    {Math.round(pair.down_down_ms)} ms
                  </td>
                  <td>{statusText(pair.status, gapLimitMs, usedText)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
