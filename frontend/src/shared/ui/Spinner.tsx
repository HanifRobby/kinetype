import styles from './Spinner.module.css'

type SpinnerProps = {
  label?: string
}

export function Spinner({ label }: SpinnerProps) {
  const icon = (
    <svg
      className={styles.spinner}
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M21 12a9 9 0 1 1-6.2-8.6" />
    </svg>
  )

  if (!label) {
    return icon
  }

  return (
    <span role="status" aria-label={label} className={styles.status}>
      {icon}
    </span>
  )
}
