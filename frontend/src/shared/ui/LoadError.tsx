import { Alert } from './Alert'
import { Button } from './Button'
import styles from './LoadError.module.css'

type LoadErrorProps = {
  message: string
  onRetry: () => void
}

export function LoadError({ message, onRetry }: LoadErrorProps) {
  return (
    <div className={styles.loadError}>
      <Alert>{message}</Alert>
      <Button variant="secondary" onClick={onRetry}>
        Try again
      </Button>
    </div>
  )
}
