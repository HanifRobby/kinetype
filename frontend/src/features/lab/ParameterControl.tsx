import { useId, useState } from 'react'
import type { ParameterField } from './parameterFields'
import styles from './ParameterControl.module.css'

type ParameterControlProps = {
  field: ParameterField
  value: number
  defaultValue: number
  onChange: (value: number) => void
}

function isInRange(value: number, field: ParameterField) {
  const wholeEnough = !Number.isInteger(field.step) || Number.isInteger(value)
  return Number.isFinite(value) && wholeEnough && value >= field.min && value <= field.max
}

export function ParameterControl({ field, value, defaultValue, onChange }: ParameterControlProps) {
  const id = useId()
  const [draft, setDraft] = useState<string | null>(null)
  const invalid = draft !== null && !isInRange(Number(draft), field)
  const unit = field.unit ? ` ${field.unit}` : ''

  function changeDraft(text: string) {
    setDraft(text)
    const parsed = Number(text)
    if (text !== '' && isInRange(parsed, field)) {
      onChange(parsed)
    }
  }

  return (
    <div className={styles.control}>
      <div className={styles.head}>
        <label htmlFor={id} className={styles.label}>
          {field.label}
        </label>
        <span className={styles.default}>
          Default {defaultValue}
          {unit}
        </span>
      </div>

      <div className={styles.inputs}>
        <input
          type="range"
          className={styles.range}
          aria-label={`${field.label} slider`}
          min={field.min}
          max={field.max}
          step={field.step}
          value={value}
          onChange={(event) => {
            setDraft(null)
            onChange(Number(event.target.value))
          }}
        />
        <input
          id={id}
          type="number"
          className={styles.number}
          min={field.min}
          max={field.max}
          step={field.step}
          value={draft ?? String(value)}
          aria-invalid={invalid || undefined}
          aria-describedby={`${id}-help`}
          onChange={(event) => changeDraft(event.target.value)}
          onBlur={() => setDraft(null)}
        />
      </div>

      <p id={`${id}-help`} className={invalid ? `${styles.help} ${styles.error}` : styles.help}>
        {invalid
          ? `Use a ${Number.isInteger(field.step) ? 'whole number' : 'value'} from ${field.min} to ${field.max}${unit}.`
          : field.explanation}
      </p>
    </div>
  )
}
