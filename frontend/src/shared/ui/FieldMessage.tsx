import styles from './FieldMessage.module.css'

type FieldMessageProps = {
  id: string
  message?: string
  isError?: boolean
  className?: string
}

export function FieldMessage({ id, message, isError = false, className }: FieldMessageProps) {
  return (
    <p
      id={id}
      role={isError ? 'alert' : undefined}
      aria-live={isError ? undefined : 'polite'}
      className={[styles.message, isError && styles.bad, className].filter(Boolean).join(' ')}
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
  )
}
