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

export function LeftOutNotes({ replay }: { replay: LabReplay }) {
  return (
    <>
      {replay.older_attempts > 0 && (
        <p className={styles.note}>{olderNote(replay.older_attempts)}</p>
      )}
      {replay.missing_samples > 0 && (
        <p className={styles.note}>{missingNote(replay.missing_samples)}</p>
      )}
    </>
  )
}
