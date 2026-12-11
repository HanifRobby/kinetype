import styles from './ScoreMeter.module.css'

type ScoreMeterProps = {
  score: number
  threshold: number
  accepted: boolean
}

function percent(value: number) {
  return `${Math.min(Math.max(value, 0), 1) * 100}%`
}

export function ScoreMeter({ score, threshold, accepted }: ScoreMeterProps) {
  return (
    <div className={styles.meter}>
      <div className={styles.scale} aria-hidden="true">
        <div className={styles.track} />
        <div
          className={`${styles.fill} ${accepted ? styles.success : styles.danger}`}
          style={{ width: percent(score) }}
        />
        <div className={styles.tick} style={{ left: percent(threshold) }} />
      </div>

      <div className={styles.labels}>
        <span className={styles.start}>0</span>
        <span className={styles.threshold} style={{ left: percent(threshold) }}>
          threshold {threshold.toFixed(2)}
        </span>
        <span className={styles.end}>1</span>
      </div>
    </div>
  )
}
