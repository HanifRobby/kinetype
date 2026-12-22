import { useId, type ComponentProps, type ReactNode } from 'react'
import styles from './TextField.module.css'

type TextFieldProps = Omit<ComponentProps<'input'>, 'className'> & {
  label: string
  hint?: string
  error?: string
  endAdornment?: ReactNode
}

export function TextField({
  label,
  hint,
  error,
  endAdornment,
  id,
  'aria-describedby': describedBy,
  ...rest
}: TextFieldProps) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const messageId = `${inputId}-message`
  const message = error ?? hint
  const isError = Boolean(error)
  const describedByIds = [describedBy, messageId].filter(Boolean).join(' ')

  return (
    <div className={styles.field}>
      <label htmlFor={inputId} className={styles.label}>
        {label}
      </label>
      <div className={endAdornment ? `${styles.box} ${styles.withAdornment}` : styles.box}>
        <input
          {...rest}
          id={inputId}
          className={styles.input}
          aria-invalid={isError ? true : undefined}
          aria-describedby={describedByIds}
        />
        {endAdornment}
      </div>
      <p
        id={messageId}
        role={isError ? 'alert' : undefined}
        aria-live={isError ? undefined : 'polite'}
        className={isError ? `${styles.message} ${styles.bad}` : styles.message}
      >
        {isError && (
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            aria-hidden="true"
            className={styles.icon}
          >
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7.5v5M12 16v.5" />
          </svg>
        )}
        {message ? <span>{message}</span> : null}
      </p>
    </div>
  )
}
