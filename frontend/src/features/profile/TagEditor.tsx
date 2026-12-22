import { useState, type FormEvent } from 'react'
import { ApiError } from '../../shared/api/client'
import { saveTags } from '../../shared/api/profileApi'
import { Alert } from '../../shared/ui/Alert'
import { Button } from '../../shared/ui/Button'
import { genericErrorMessage } from '../../shared/ui/messages'
import { TextField } from '../../shared/ui/TextField'
import styles from './TagEditor.module.css'

const maxTags = 5
const maxTagInputLength = 64

type TagEditorProps = {
  attemptId: number
  tags: string[]
  onSaved: () => void
}

export function TagEditor({ attemptId, tags, onSaved }: TagEditorProps) {
  const [draft, setDraft] = useState('')
  const [refusal, setRefusal] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)

  async function save(nextTags: string[]) {
    setPending(true)
    setFailed(false)
    setRefusal(null)
    try {
      await saveTags(attemptId, nextTags)
      onSaved()
      return true
    } catch (error) {
      if (error instanceof ApiError && error.status === 422) {
        setRefusal(error.detail)
      } else {
        setFailed(true)
      }
      return false
    } finally {
      setPending(false)
    }
  }

  async function addTag(event: FormEvent) {
    event.preventDefault()
    const tag = draft.trim().toLowerCase()
    if (await save([...tags.filter((existing) => existing !== tag), tag])) {
      setDraft('')
    }
  }

  return (
    <div className={styles.editor}>
      <h3 className={styles.heading}>Tags</h3>

      {tags.length > 0 ? (
        <ul className={styles.tags}>
          {tags.map((tag) => (
            <li key={tag} className={styles.tag}>
              {tag}
              <button
                type="button"
                className={styles.remove}
                aria-label={`Remove tag ${tag}`}
                disabled={pending}
                onClick={() => void save(tags.filter((existing) => existing !== tag))}
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.hint}>
          No tags yet. Tag a check with how you typed, for example tired or laptop-keyboard.
        </p>
      )}

      {tags.length >= maxTags ? (
        <p className={styles.hint}>
          A check can have up to {maxTags} tags. Remove one to add another.
        </p>
      ) : (
        <form className={styles.form} onSubmit={(event) => void addTag(event)}>
          <TextField
            label="Add a tag"
            value={draft}
            maxLength={maxTagInputLength}
            disabled={pending}
            error={refusal ?? undefined}
            onChange={(event) => {
              setDraft(event.target.value)
              setRefusal(null)
            }}
          />
          <Button type="submit" variant="secondary" busy={pending}>
            Add tag
          </Button>
        </form>
      )}

      {failed && <Alert>{genericErrorMessage}</Alert>}
    </div>
  )
}
