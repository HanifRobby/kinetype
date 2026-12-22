import { useId } from 'react'
import type { AttemptReplay, PoisonReplaySummary } from '../../shared/api/types'
import { attemptLabelDisplay } from '../../shared/format/attemptLabelDisplay'
import { formatDateTime } from '../../shared/format/formatDate'
import { ButtonLink } from '../../shared/ui/ButtonLink'
import { Card } from '../../shared/ui/Card'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import labStyles from './LabPage.module.css'
import styles from './PoisoningDemo.module.css'

type PoisoningDemoProps = {
  someoneElseAttempts: AttemptReplay[]
  poisonAttemptId: number | null
  poison: PoisonReplaySummary | null
  onSelectAttempt: (attemptId: number | null) => void
}

function formatDelta(value: number) {
  return `${value > 0 ? '+' : ''}${value.toFixed(2)}`
}

function DecisionCell({
  score,
  accepted,
  label,
}: {
  score: number | null
  accepted: boolean | null
  label: AttemptReplay['label']
}) {
  if (score === null || accepted === null) {
    return <span className={labStyles.muted}>No score</span>
  }

  const display = attemptLabelDisplay[label]
  return (
    <span className={labStyles.decision}>
      <span className={labStyles.mono}>{score.toFixed(2)}</span>
      <StatusBadge tone={accepted ? 'success' : 'danger'}>
        {accepted ? display.acceptedBadge : display.rejectedBadge}
      </StatusBadge>
    </span>
  )
}

export function PoisoningDemo({
  someoneElseAttempts,
  poisonAttemptId,
  poison,
  onSelectAttempt,
}: PoisoningDemoProps) {
  const selectId = useId()

  return (
    <Card aria-labelledby="lab-poisoning">
      <h2 id="lab-poisoning" className={labStyles.heading}>
        Profile poisoning demo
      </h2>

      <p className={labStyles.explain}>
        Choose one someone-else check and replay as if the verifier had accepted and learned it.
      </p>

      {someoneElseAttempts.length === 0 ? (
        <div className={styles.empty}>
          <p className={labStyles.muted}>
            No someone-else checks yet. Have someone else try a sentence first, then replay what
            happens if their typing enters your profile.
          </p>
          <ButtonLink to="/someone-else" variant="secondary">
            Let someone else try
          </ButtonLink>
        </div>
      ) : (
        <div className={styles.picker}>
          <label htmlFor={selectId} className={styles.label}>
            Someone-else check to treat as learned
          </label>
          <select
            id={selectId}
            className={styles.select}
            value={poisonAttemptId === null ? '' : String(poisonAttemptId)}
            onChange={(event) => {
              const raw = event.target.value
              onSelectAttempt(raw === '' ? null : Number(raw))
            }}
          >
            <option value="">None (off)</option>
            {someoneElseAttempts.map((attempt) => (
              <option key={attempt.id} value={String(attempt.id)}>
                Check #{attempt.id} ({formatDateTime(attempt.created_at)}, score{' '}
                {attempt.original_score.toFixed(2)})
              </option>
            ))}
          </select>
        </div>
      )}

      {poison && (
        <>
          <div className={labStyles.stats}>
            <div className={labStyles.stat}>
              <span className={labStyles.statLabel}>Clean threshold</span>
              <span className={labStyles.statValue}>{poison.threshold_before.toFixed(2)}</span>
            </div>
            <div className={labStyles.stat}>
              <span className={labStyles.statLabel}>Poisoned threshold</span>
              <span className={labStyles.statValue}>{poison.threshold_after.toFixed(2)}</span>
            </div>
            <div className={labStyles.stat}>
              <span className={labStyles.statLabel}>Threshold shift</span>
              <span
                className={`${labStyles.statValue} ${
                  poison.threshold_delta !== 0 ? styles.shifted : ''
                }`}
              >
                {formatDelta(poison.threshold_delta)}
              </span>
            </div>
          </div>

          {poison.later_checks.length === 0 ? (
            <p className={labStyles.muted}>
              No later checks came after this attempt. Pick an earlier someone-else check to see
              later scores move.
            </p>
          ) : (
            <div className={labStyles.scroll}>
              <table className={labStyles.table} aria-label="Later checks after poisoning">
                <thead>
                  <tr>
                    <th>Later check</th>
                    <th>Clean</th>
                    <th>Poisoned</th>
                    <th>Score shift</th>
                  </tr>
                </thead>
                <tbody>
                  {poison.later_checks.map((check) => (
                    <tr key={check.attempt_id}>
                      <td>
                        <div className={styles.checkCell}>
                          <span>{formatDateTime(check.created_at)}</span>
                          <span className={styles.who}>
                            {attemptLabelDisplay[check.label].name}
                          </span>
                        </div>
                      </td>
                      <td>
                        <DecisionCell
                          score={check.clean_score}
                          accepted={check.clean_accepted}
                          label={check.label}
                        />
                      </td>
                      <td>
                        <DecisionCell
                          score={check.poisoned_score}
                          accepted={check.poisoned_accepted}
                          label={check.label}
                        />
                      </td>
                      <td>
                        <span className={labStyles.decision}>
                          <span className={labStyles.mono}>
                            {check.score_delta === null
                              ? 'No score'
                              : formatDelta(check.score_delta)}
                          </span>
                          {check.decision_flipped && (
                            <StatusBadge tone="danger">Flipped</StatusBadge>
                          )}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </Card>
  )
}
