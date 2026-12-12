import { fetchProfile } from '../api/profileApi'
import { useLoad } from '../api/useLoad'
import { formatDay } from '../format/formatDate'
import styles from './ProfileBuiltOn.module.css'

export function ProfileBuiltOn() {
  const { data: profile } = useLoad(fetchProfile)

  if (!profile) {
    return null
  }

  return <span className={styles.builtOn}>Profile built {formatDay(profile.enrolled_at)}</span>
}
