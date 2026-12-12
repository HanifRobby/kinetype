import type { KeyEvent } from '../api/types'
import styles from './RhythmTrack.module.css'

type RhythmTrackProps = {
  events: KeyEvent[]
  visible: boolean
}

const pixelsPerMillisecond = 0.11
const minimumBarWidth = 4
const trackPadding = 8
const barSpacing = 2

function layoutBars(events: KeyEvent[]) {
  const releasedEvents = events.filter((event) => event.up > event.down)
  let left = trackPadding

  return releasedEvents.map((event, index) => {
    const width = Math.max(
      minimumBarWidth,
      Math.round((event.up - event.down) * pixelsPerMillisecond),
    )
    const bar = { left, width }
    const next = releasedEvents[index + 1]
    const flight = next ? Math.max(0, next.down - event.up) : 0
    left += width + Math.round(flight * pixelsPerMillisecond) + barSpacing

    return bar
  })
}

export function RhythmTrack({ events, visible }: RhythmTrackProps) {
  if (!visible) {
    return null
  }

  const bars = layoutBars(events)
  const lastBar = bars[bars.length - 1]
  const stripWidth = lastBar ? lastBar.left + lastBar.width + trackPadding : 0

  return (
    <div className={styles.rhythm}>
      <div className={styles.track} aria-hidden="true">
        <div
          data-strip
          className={styles.strip}
          style={{ width: stripWidth, left: `min(0px, calc(100% - ${stripWidth}px))` }}
        >
          {bars.map((bar, index) => (
            <div
              key={index}
              data-bar
              className={styles.bar}
              style={{ left: bar.left, width: bar.width }}
            />
          ))}
        </div>
      </div>
      <p className={styles.caption}>
        Each bar is one key. Its length is how long you held the key; the gap is the pause before
        the next one.
      </p>
    </div>
  )
}
