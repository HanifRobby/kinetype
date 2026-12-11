import styles from './ProgressSegments.module.css'

type ProgressSegmentsProps = {
  total: number
  done: number
}

function segmentClass(index: number, done: number) {
  if (index < done) {
    return styles.done
  }
  return index === done ? styles.current : styles.remaining
}

export function ProgressSegments({ total, done }: ProgressSegmentsProps) {
  return (
    <div
      className={styles.segments}
      style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }}
      aria-hidden="true"
    >
      {Array.from({ length: total }, (_, index) => (
        <div key={index} className={`${styles.segment} ${segmentClass(index, done)}`} />
      ))}
    </div>
  )
}
