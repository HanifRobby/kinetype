import { StatusBadge } from '../../shared/ui/StatusBadge'
import styles from './RhythmIllustration.module.css'

const pixelsPerMillisecond = 0.8
const keyColumnWidth = 96
const keyColumnStep = 104
const firstKeyOffset = 24

const exampleKeys = [
  { letter: 'q', youMs: 92, usualLowMs: 70, usualHighMs: 110 },
  { letter: 'u', youMs: 78, usualLowMs: 62, usualHighMs: 96 },
  { letter: 'i', youMs: 70, usualLowMs: 58, usualHighMs: 88 },
  { letter: 'c', youMs: 101, usualLowMs: 80, usualHighMs: 118 },
  { letter: 'k', youMs: 84, usualLowMs: 66, usualHighMs: 104 },
]

function toPixels(milliseconds: number) {
  return `${Math.round(milliseconds * pixelsPerMillisecond)}px`
}

export function RhythmIllustration() {
  return (
    <figure
      className={styles.figure}
      aria-label="Example: each key in the word quick drawn as a bar, your timing in blue over your usual range in yellow"
    >
      <div className={styles.top}>
        <span className={styles.caption}>Typing “quick”, compared with your profile</span>
        <StatusBadge tone="success">Verified, 0.82</StatusBadge>
      </div>

      <div className={styles.board}>
        {exampleKeys.map((key, index) => (
          <div
            key={key.letter}
            className={styles.key}
            style={{ left: firstKeyOffset + index * keyColumnStep, width: keyColumnWidth }}
          >
            <span className={styles.letter}>{key.letter}</span>
            <div className={styles.track}>
              <div
                className={styles.usual}
                style={{
                  left: toPixels(key.usualLowMs),
                  width: toPixels(key.usualHighMs - key.usualLowMs),
                }}
              />
              <div className={styles.you} style={{ width: toPixels(key.youMs) }} />
            </div>
            <span className={styles.value}>{key.youMs} ms</span>
          </div>
        ))}
      </div>

      <div className={styles.legend}>
        <span className={styles.legendYou}>
          <span className={styles.swatchYou} />
          You, just now
        </span>
        <span className={styles.legendUsual}>
          <span className={styles.swatchUsual} />
          Your usual range
        </span>
        <span className={styles.caption}>Bar length is how long each key was held.</span>
      </div>
    </figure>
  )
}
