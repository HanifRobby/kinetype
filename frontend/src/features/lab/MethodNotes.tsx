import type { MethodName } from '../../shared/api/types'
import { Card } from '../../shared/ui/Card'
import styles from './LabPage.module.css'
import { type MethodSetting, methodFields } from './methodFields'
import { parameterFields } from './parameterFields'

const settingRows: Array<{ key: MethodSetting; label: string }> = [
  ...parameterFields,
  { key: 'features', label: 'Timings compared per key pair' },
]

export function MethodNotes({ methods }: { methods: MethodName[] }) {
  return (
    <Card aria-labelledby="lab-method-notes">
      <h2 id="lab-method-notes" className={styles.heading}>
        What each method measures
      </h2>

      {methods.map((method) => (
        <div key={method} className={styles.methodNote}>
          <h3 className={styles.subheading}>{methodFields[method].label}</h3>
          <p className={styles.explain}>{methodFields[method].explanation}</p>
        </div>
      ))}

      <h3 id="lab-method-settings" className={styles.subheading}>
        Settings each method uses
      </h3>
      <div className={styles.scroll}>
        <table className={styles.table} aria-labelledby="lab-method-settings">
          <thead>
            <tr>
              <th>Setting</th>
              {methods.map((method) => (
                <th key={method}>{methodFields[method].label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {settingRows.map((setting) => (
              <tr key={setting.key}>
                <th scope="row" className={styles.rowHeading}>
                  {setting.label}
                </th>
                {methods.map((method) =>
                  methodFields[method].unused.includes(setting.key) ? (
                    <td key={method} className={styles.muted}>
                      Not used
                    </td>
                  ) : (
                    <td key={method}>Used</td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
