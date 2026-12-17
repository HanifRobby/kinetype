import type { MethodName } from '../../shared/api/types'
import styles from './LabPage.module.css'
import { type MethodSetting, methodFields } from './methodFields'

const listFormat = new Intl.ListFormat('en', { type: 'conjunction' })

type NotUsedNoteProps = {
  setting: MethodSetting
  methods: MethodName[]
}

export function NotUsedNote({ setting, methods }: NotUsedNoteProps) {
  const ignoring = methods.filter((method) => methodFields[method].unused.includes(setting))

  if (ignoring.length === 0) {
    return null
  }

  const labels = ignoring.map((method) => methodFields[method].label)
  return <p className={styles.notUsed}>Not used by {listFormat.format(labels)}.</p>
}
