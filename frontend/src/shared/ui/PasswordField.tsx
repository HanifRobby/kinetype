import { useState, type ComponentProps } from 'react'
import styles from './PasswordField.module.css'
import { TextField } from './TextField'

type PasswordFieldProps = Omit<ComponentProps<typeof TextField>, 'type' | 'endAdornment'> & {
  hideSignal?: number
}

export function PasswordField({ hideSignal, label, ...rest }: PasswordFieldProps) {
  const [visible, setVisible] = useState(false)
  const [prevSignal, setPrevSignal] = useState(hideSignal)

  if (hideSignal !== prevSignal) {
    setPrevSignal(hideSignal)
    setVisible(false)
  }

  const toggleLabel = `${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`

  return (
    <TextField
      {...rest}
      label={label}
      type={visible ? 'text' : 'password'}
      endAdornment={
        <button
          type="button"
          className={styles.toggle}
          aria-label={toggleLabel}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setVisible((current) => !current)}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
            <circle cx="12" cy="12" r="3" />
            {visible && <path d="M4 4l16 16" />}
          </svg>
        </button>
      }
    />
  )
}
