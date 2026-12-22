import { useId, type ComponentProps, type ReactNode } from 'react'
import { FieldMessage } from './FieldMessage'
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
      <FieldMessage id={messageId} message={message} isError={isError} />
    </div>
  )
}
