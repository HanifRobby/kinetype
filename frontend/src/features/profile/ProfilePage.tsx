import { useState } from 'react'
import { Link } from 'react-router'
import { fetchAttempts, fetchProfile } from '../../shared/api/profileApi'
import { useLoad } from '../../shared/api/useLoad'
import { formatDay } from '../../shared/format/formatDate'
import { useRebuildProfile } from '../../shared/session/useRebuildProfile'
import { Alert } from '../../shared/ui/Alert'
import { ButtonLink } from '../../shared/ui/ButtonLink'
import { Card } from '../../shared/ui/Card'
import { LoadError } from '../../shared/ui/LoadError'
import { genericErrorMessage } from '../../shared/ui/messages'
import { PageShell } from '../../shared/ui/PageShell'
import { Spinner } from '../../shared/ui/Spinner'
import { AttemptList } from './AttemptList'
import { CheckDetails } from './CheckDetails'
import styles from './ProfilePage.module.css'
import { SampleList } from './SampleList'

const enrollmentSentences = 5

function loadOverview() {
  return Promise.all([fetchProfile(), fetchAttempts()])
}

export function ProfilePage() {
  const {
    rebuild: rebuildProfile,
    pending: rebuildPending,
    failed: rebuildFailed,
  } = useRebuildProfile()
  const { data, failed, retry } = useLoad(loadOverview)
  const [pickedId, setPickedId] = useState<number | null>(null)

  if (failed || !data) {
    return (
      <PageShell headerMode="app" wide>
        <h1>Your typing profile</h1>
        {failed ? (
          <LoadError message="Your profile could not load." onRetry={retry} />
        ) : (
          <Spinner label="Loading profile" />
        )}
      </PageShell>
    )
  }

  const [profile, attempts] = data
  const selectedId = pickedId ?? attempts[0]?.id

  return (
    <PageShell headerMode="app" wide>
      <div className={styles.top}>
        <div className={styles.title}>
          <h1>Your typing profile</h1>
          <p className={styles.subtitle}>
            Built from {enrollmentSentences} sentences on {formatDay(profile.enrolled_at)}. Typing
            feels different now?{' '}
            <button
              type="button"
              className={styles.rebuild}
              disabled={rebuildPending}
              onClick={() => void rebuildProfile()}
            >
              Rebuild your profile
            </button>
            .
          </p>
          <p className={styles.subtitle}>
            Curious how other verifier settings would decide your checks? Open the{' '}
            <Link to="/lab">verifier lab</Link>.
          </p>
        </div>

        <div className={styles.stats}>
          <div className={styles.stat}>
            <span className={styles.statLabel}>Threshold</span>
            <span className={styles.statValue}>{profile.threshold.toFixed(2)}</span>
          </div>
          <div className={styles.stat}>
            <span className={styles.statLabel}>Key pairs in profile</span>
            <span className={styles.statValue}>{profile.profile_pairs}</span>
          </div>
          <div className={styles.stat}>
            <span className={styles.statLabel}>Verified this week</span>
            <span className={styles.statValue}>
              {profile.week_verified} of {profile.week_checks}
            </span>
          </div>
          <ButtonLink to="/challenge" className={styles.practice}>
            Run a practice check
          </ButtonLink>
        </div>
      </div>

      {rebuildFailed && <Alert>{genericErrorMessage}</Alert>}

      {selectedId === undefined ? (
        <Card>
          <p className={styles.empty}>
            No checks yet. Run a practice check to see how your typing compares.
          </p>
        </Card>
      ) : (
        <div className={styles.columns}>
          <AttemptList
            attempts={attempts}
            totalCount={profile.attempts_total}
            selectedId={selectedId}
            onSelect={setPickedId}
          />
          <CheckDetails key={selectedId} attemptId={selectedId} />
        </div>
      )}

      <SampleList />
    </PageShell>
  )
}
