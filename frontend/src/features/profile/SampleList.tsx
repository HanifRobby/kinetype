import { Link } from 'react-router'
import { fetchSamples } from '../../shared/api/inspectApi'
import { useLoad } from '../../shared/api/useLoad'
import { formatDateTime } from '../../shared/format/formatDate'
import { LoadError } from '../../shared/ui/LoadError'
import { Spinner } from '../../shared/ui/Spinner'
import styles from './SampleList.module.css'

export function SampleList() {
  const { data: samples, failed, retry } = useLoad(fetchSamples)

  return (
    <section className={styles.list} aria-labelledby="samples-heading">
      <h2 id="samples-heading">Enrollment samples</h2>

      {failed && <LoadError message="Your samples could not load." onRetry={retry} />}
      {!failed && !samples && <Spinner label="Loading samples" />}

      {samples && (
        <ol className={styles.rows}>
          {samples.map((sample, index) => (
            <li key={sample.id} className={styles.row}>
              <span className={styles.number}>{index + 1}</span>
              <span className={styles.sentence}>{sample.sentence}</span>
              <span className={styles.meta}>
                {sample.key_count} keys, {formatDateTime(sample.created_at)}
              </span>
              <Link
                to={`/inspect/sample/${sample.id}`}
                className={styles.inspect}
                aria-label={`Inspect keystrokes of sample ${index + 1}`}
              >
                Inspect keystrokes
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
