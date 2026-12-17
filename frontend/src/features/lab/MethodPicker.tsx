import type { MethodName } from '../../shared/api/types'
import styles from './LabPage.module.css'
import { methodFields } from './methodFields'

type MethodPickerProps = {
  options: MethodName[]
  chosen: MethodName[]
  onChange: (methods: MethodName[]) => void
}

export function MethodPicker({ options, chosen, onChange }: MethodPickerProps) {
  function toggle(method: MethodName) {
    onChange(
      options.filter((item) => (item === method ? !chosen.includes(item) : chosen.includes(item))),
    )
  }

  return (
    <fieldset className={styles.features}>
      <legend className={styles.legend}>Methods compared</legend>

      {options.map((method) => (
        <label key={method} className={styles.feature}>
          <input
            type="checkbox"
            checked={method === 'median_mad' || chosen.includes(method)}
            disabled={method === 'median_mad'}
            onChange={() => toggle(method)}
          />
          <span>
            <span className={styles.featureLabel}>{methodFields[method].label}</span>
            <span className={styles.help}>{methodFields[method].summary}</span>
          </span>
        </label>
      ))}
    </fieldset>
  )
}
