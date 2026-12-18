import { useCallback } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import { fetchInspection, type InspectionSource } from '../../shared/api/inspectApi'
import type { AnomalyKind, Inspection, QuantizationEstimate } from '../../shared/api/types'
import { useLoad } from '../../shared/api/useLoad'
import { attemptLabelDisplay } from '../../shared/format/attemptLabelDisplay'
import { formatDateTime } from '../../shared/format/formatDate'
import { Card } from '../../shared/ui/Card'
import { LoadError } from '../../shared/ui/LoadError'
import { PageShell } from '../../shared/ui/PageShell'
import { Spinner } from '../../shared/ui/Spinner'
import { hertz, inspectionNotes, skippedCount } from './inspectionNotes'
import styles from './InspectPage.module.css'
import { IntervalHistogram } from './IntervalHistogram'
import { PairDecisions } from './PairDecisions'
import { Timeline } from './Timeline'

const sources: InspectionSource[] = ['attempt', 'sample']

const anomalyNames: Record<AnomalyKind, string> = {
  zero_hold: '0 ms holds',
  modifier: 'Modifier keys',
  backspace: 'Backspace',
  dead_or_unidentified: 'Dead or unidentified keys',
  long_pause: 'Long pauses',
}

function isSource(value: string | undefined): value is InspectionSource {
  return sources.includes(value as InspectionSource)
}

function stepText(estimate: QuantizationEstimate) {
  return estimate.step_ms === null
    ? 'None found'
    : `about ${estimate.step_ms} ms (${hertz(estimate.step_ms)} Hz)`
}

function histogramDomain(inspection: Inspection): [number, number] {
  const starts = [...inspection.down_down_histogram, ...inspection.up_down_histogram].map(
    (bin) => bin.start_ms,
  )
  return [Math.min(0, ...starts), Math.max(1, ...starts) + 1]
}

function InspectionView({ inspection }: { inspection: Inspection }) {
  const usedPairs = inspection.pairs.filter((pair) => pair.status === 'used').length
  const domain = histogramDomain(inspection)
  const when = formatDateTime(inspection.created_at)
  const quantization = inspection.quantization
  const stepMs = quantization?.step_ms ?? null

  return (
    <>
      <div className={styles.top}>
        <Link to="/profile" className={styles.back}>
          Back to your profile
        </Link>
        <h1>Inspect keystrokes</h1>
        <p className={styles.subtitle}>
          {inspection.source === 'attempt' ? `Check on ${when}` : `Enrollment sample from ${when}`}.
          These are the raw key events the browser gave, exactly as stored.
        </p>
        {inspection.label && (
          <p className={styles.label}>
            {attemptLabelDisplay[inspection.label].inspectionDescription}
          </p>
        )}
        <p className={styles.typed}>{inspection.typed_text}</p>
      </div>

      <Card aria-labelledby="facts-heading">
        <h2 id="facts-heading" className={styles.cardTitle}>
          Facts
        </h2>

        <dl className={styles.facts}>
          <div>
            <dt>Timestamp resolution</dt>
            <dd>{inspection.timestamp_resolution_ms} ms</dd>
          </div>
          {quantization && (
            <>
              <div>
                <dt>Quantization step</dt>
                <dd>{stepText(quantization)}</dd>
              </div>
              <div>
                <dt>Step confidence</dt>
                <dd>
                  {quantization.concentration} over {quantization.interval_count} intervals
                </dd>
              </div>
            </>
          )}
          <div>
            <dt>Key presses</dt>
            <dd>{inspection.events.length}</dd>
          </div>
          <div>
            <dt>Overlaps</dt>
            <dd>{inspection.overlaps.length}</dd>
          </div>
          <div>
            <dt>{inspection.source === 'sample' ? 'Pairs for profile' : 'Pairs used'}</dt>
            <dd>
              {usedPairs} of {inspection.pairs.length}
            </dd>
          </div>
          {inspection.anomalies.map((anomaly) => (
            <div key={anomaly.kind}>
              <dt>{anomalyNames[anomaly.kind]}</dt>
              <dd>
                {anomaly.event_indices.length}
                <span className={styles.verifier}>
                  {skippedCount(anomaly, inspection.events) === 0
                    ? 'used'
                    : `${skippedCount(anomaly, inspection.events)} skipped`}
                </span>
              </dd>
            </div>
          ))}
        </dl>

        <ul className={styles.notes}>
          {inspectionNotes(inspection).map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      </Card>

      <Card aria-labelledby="timeline-heading">
        <h2 id="timeline-heading" className={styles.cardTitle}>
          Timeline
        </h2>
        <p className={styles.explain}>
          One row per key press, from key down to key up, on a shared time axis.
        </p>
        <Timeline events={inspection.events} overlaps={inspection.overlaps} />
      </Card>

      <Card aria-labelledby="intervals-heading">
        <h2 id="intervals-heading" className={styles.cardTitle}>
          Intervals
        </h2>
        <p className={styles.explain}>
          How often each interval appears, in 1 ms bins, up to the {inspection.gap_limit_ms} ms
          pause limit.
          {quantization?.step_ms === null && ' No common step was found.'}
          {stepMs !== null &&
            ` Dashed lines mark every ${stepMs} ms of the estimated step where there is room to draw them; bars that sit on them show the step.`}
        </p>
        <IntervalHistogram
          title="Press to press (down to down)"
          bins={inspection.down_down_histogram}
          domainMs={domain}
          stepMs={stepMs}
        />
        <IntervalHistogram
          title="Release to press (up to down, below 0 is an overlap)"
          bins={inspection.up_down_histogram}
          domainMs={domain}
          stepMs={stepMs}
        />
      </Card>

      <Card aria-labelledby="pairs-heading">
        <h2 id="pairs-heading" className={styles.cardTitle}>
          Key pairs the verifier sees
        </h2>
        <PairDecisions
          pairs={inspection.pairs}
          gapLimitMs={inspection.gap_limit_ms}
          usedText={inspection.source === 'sample' ? 'Go into your profile' : 'Used'}
        />
      </Card>
    </>
  )
}

export function InspectPage() {
  const { source, id = '' } = useParams()
  const valid = isSource(source)
  const loadInspection = useCallback(
    () => fetchInspection(valid ? source : 'attempt', Number(id)),
    [valid, source, id],
  )
  const { data, failed, retry } = useLoad(loadInspection, valid)

  if (!valid) {
    return <Navigate to="/profile" replace />
  }

  return (
    <PageShell headerMode="app" wide>
      {data ? (
        <InspectionView inspection={data} />
      ) : (
        <>
          <h1>Inspect keystrokes</h1>
          {failed ? (
            <LoadError message="These keystrokes could not load." onRetry={retry} />
          ) : (
            <Spinner label="Loading keystrokes" />
          )}
        </>
      )}
    </PageShell>
  )
}
