import styles from './AttemptPips.module.css'

type AttemptPipsProps = {
  total: number
  used: number
}

function pipClass(index: number, used: number) {
  if (index < used) {
    return styles.used
  }
  return index === used ? styles.current : styles.remaining
}

export function AttemptPips({ total, used }: AttemptPipsProps) {
  const currentAttempt = Math.min(used + 1, total)

  return (
    <div className={styles.pips}>
      {Array.from({ length: total }, (_, index) => (
        <span key={index} className={`${styles.pip} ${pipClass(index, used)}`} aria-hidden="true" />
      ))}
      <span className={styles.label}>
        Attempt {currentAttempt} of {total}
      </span>
    </div>
  )
}
