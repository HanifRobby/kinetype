import { useSession } from '../../shared/session/useSession'
import { backupNote, serverLogNote } from '../../shared/ui/messages'
import { PageShell } from '../../shared/ui/PageShell'
import styles from './PrivacyPage.module.css'

export function PrivacyPage() {
  const { session, loading, loadFailed } = useSession()
  const showNotes = !loading && (session.public || loadFailed)

  return (
    <PageShell headerMode="public">
      <h1>How your data is used</h1>

      <dl className={styles.facts}>
        <dt>What is stored</dt>
        <dd>
          <ul>
            <li>Your username and a hash of your password</li>
            <li>The keys you press in the practice sentences, and when</li>
            <li>The text you type</li>
            <li>Your scores, tags and profile settings</li>
            <li>The number of failed tries, and the time of each sample and check</li>
            <li>The time you agreed to this text, and its version</li>
          </ul>
        </dd>
        {showNotes && <dd>{serverLogNote}</dd>}

        <dt>Why</dt>
        <dd>
          Only to try keystroke verification in KineType. It is not used for research and not
          shared.
        </dd>
        <dd>
          A second, trained method also scores your checks, to measure how often it is wrong. For
          this, practice sentences and checks of different people on this server are compared with
          each other. It does not decide whether you pass.
        </dd>

        <dt>Who can reach it</dt>
        <dd>The person who runs this server.</dd>

        <dt>How to delete it</dt>
        <dd>
          Open Settings and choose "Delete account". If you cannot pass the typing check, use the
          link below the check. You only need your password.{showNotes ? ` ${backupNote}` : ''}
        </dd>
      </dl>
    </PageShell>
  )
}
