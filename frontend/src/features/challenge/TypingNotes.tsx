import type { ReactNode } from 'react'
import styles from './TypingNotes.module.css'

export function HiddenRhythmNote({ children }: { children: ReactNode }) {
  return (
    <div className={styles.hiddenNote}>
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M9.9 4.2A9 9 0 0 1 21 12a9 9 0 0 1-1.6 3" />
        <path d="M6.6 6.6A9 9 0 0 0 3 12s3 7 9 7a9 9 0 0 0 5.4-1.6" />
        <path d="m2 2 20 20" />
      </svg>
      <span>{children}</span>
    </div>
  )
}

type TypoRulesProps = {
  typos: number
  maxTypos: number
}

export function TypoRules({ typos, maxTypos }: TypoRulesProps) {
  return (
    <div className={styles.rules}>
      <span>
        Paste is off here. Up to {maxTypos} typos are fine; fix them as you normally would.
      </span>
      <span className={typos > maxTypos ? styles.overLimit : undefined} aria-live="polite">
        Typos {typos} of {maxTypos}
      </span>
    </div>
  )
}
