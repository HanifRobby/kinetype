import type { InputHTMLAttributes, ReactNode, RefObject } from 'react'
import styles from './TypingStage.module.css'

type TypingStageProps = {
  inputRef: RefObject<HTMLInputElement | null>
  inputProps: InputHTMLAttributes<HTMLInputElement>
  readOnly: boolean
  error?: boolean
  children: ReactNode
  actions: ReactNode
}

export function TypingStage({
  inputRef,
  inputProps,
  readOnly,
  error = false,
  children,
  actions,
}: TypingStageProps) {
  return (
    <>
      <div
        className={error ? `${styles.stage} ${styles.error}` : styles.stage}
        onClick={() => inputRef.current?.focus()}
      >
        <input
          {...inputProps}
          ref={inputRef}
          readOnly={readOnly}
          aria-label="Type the sentence shown"
          className={styles.input}
        />
        {children}
      </div>

      <div className={styles.actions}>{actions}</div>
    </>
  )
}
