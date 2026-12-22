import type { LabReplay } from '../../shared/api/types'
import styles from './LabPage.module.css'

function olderNote(count: number) {
  return count === 1
    ? '1 older check was made with a previous profile and is left out.'
    : `${count} older checks were made with a previous profile and are left out.`
}

function missingNote(count: number) {
  return count === 1
    ? '1 check has no stored keystrokes and is left out.'
    : `${count} checks have no stored keystrokes and are left out.`
}

function beyondLimitNote(count: number) {
  return count === 1
    ? 'Your oldest check is past the history limit and is left out.'
    : `${count} of your oldest checks are past the history limit and are left out.`
}

export function LeftOutNotes({ replay }: { replay: LabReplay }) {
  return (
    <>
      {replay.older_attempts > 0 && (
        <p className={styles.note}>{olderNote(replay.older_attempts)}</p>
      )}
      {replay.beyond_limit > 0 && (
        <p className={styles.note}>{beyondLimitNote(replay.beyond_limit)}</p>
      )}
      {replay.missing_samples > 0 && (
        <p className={styles.note}>{missingNote(replay.missing_samples)}</p>
      )}
    </>
  )
}
