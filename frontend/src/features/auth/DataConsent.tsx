import { useId } from 'react'
import { backupNote, serverLogNote } from '../../shared/ui/messages'
import styles from './DataConsent.module.css'

type DataConsentProps = {
  checked: boolean
  onChange: (checked: boolean) => void
}

export function DataConsent({ checked, onChange }: DataConsentProps) {
  const headingId = useId()

  return (
    <section className={styles.consent} aria-labelledby={headingId}>
      <h2 id={headingId} className={styles.title}>
        Your data
      </h2>

      <dl className={styles.facts}>
        <div>
          <dt>What is stored</dt>
          <dd>
            Your username, a hash of your password, the keys you press in the practice sentences and
            when, the text you type, your scores, tags and profile settings, the number of failed
            tries, and the time of each sample and check. {serverLogNote}
          </dd>
        </div>
        <div>
          <dt>Why</dt>
          <dd>
            Only to try keystroke verification in KineType. It is not used for research and not
            shared.
          </dd>
        </div>
        <div>
          <dt>Who can reach it</dt>
          <dd>The person who runs this server.</dd>
        </div>
        <div>
          <dt>How to delete it</dt>
          <dd>
            Sign in with your password and choose "Delete my account". You do not need to pass the
            typing check. {backupNote}
          </dd>
        </div>
      </dl>

      <label className={styles.agree}>
        <input
          type="checkbox"
          required
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
        />
        I agree that this server stores this data
      </label>
    </section>
  )
}
