import { useId, useState } from 'react'
import type { ParameterBounds } from '../../shared/api/types'
import type { ParameterField } from './parameterFields'
import styles from './ParameterControl.module.css'

type ParameterControlProps = {
  field: ParameterField
  bounds: ParameterBounds
  value: number
  defaultValue: number
  onChange: (value: number) => void
}

function isAllowed(value: number, bounds: ParameterBounds) {
  const wholeEnough = !bounds.whole || Number.isInteger(value)
  return Number.isFinite(value) && wholeEnough && value >= bounds.min && value <= bounds.max
}

export function ParameterControl({
  field,
  bounds,
  value,
  defaultValue,
  onChange,
}: ParameterControlProps) {
  const id = useId()
  const [draft, setDraft] = useState<string | null>(null)
  const invalid = draft !== null && !isAllowed(Number(draft), bounds)
  const unit = field.unit ? ` ${field.unit}` : ''

  function changeDraft(text: string) {
    setDraft(text)
    const parsed = Number(text)
    if (text !== '' && isAllowed(parsed, bounds)) {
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
          min={bounds.min}
          max={bounds.max}
          step={bounds.step}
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
          min={bounds.min}
          max={bounds.max}
          step={bounds.whole ? 1 : 'any'}
          value={draft ?? String(value)}
          aria-invalid={invalid || undefined}
          aria-describedby={`${id}-help`}
          onChange={(event) => changeDraft(event.target.value)}
          onBlur={() => setDraft(null)}
        />
      </div>

      <p id={`${id}-help`} className={invalid ? `${styles.help} ${styles.error}` : styles.help}>
        {invalid
          ? `Use a ${bounds.whole ? 'whole number' : 'value'} from ${bounds.min} to ${bounds.max}${unit}.`
          : field.explanation}
      </p>
    </div>
  )
}
