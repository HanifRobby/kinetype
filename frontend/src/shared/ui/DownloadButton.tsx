import { useState } from 'react'
import { ApiError, apiDownload } from '../api/client'
import { Alert } from './Alert'
import buttonStyles from './Button.module.css'
import styles from './DownloadButton.module.css'

type DownloadButtonProps = {
  path: string
  variant?: 'link' | 'button'
  children: string
}

function saveFile(file: Blob, filename: string) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export function DownloadButton({ path, variant = 'link', children }: DownloadButtonProps) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string>()

  async function download() {
    if (busy) {
      return
    }

    setBusy(true)
    setMessage(undefined)

    try {
      const { file, filename } = await apiDownload(path)
      saveFile(file, filename)
    } catch (error) {
      setMessage(
        error instanceof ApiError && error.status === 429
          ? error.detail
          : 'The download stopped before it was complete. No file was saved. Try again.',
      )
    }

    setBusy(false)
  }

  const buttonClassName =
    variant === 'button' ? `${buttonStyles.button} ${buttonStyles.secondary}` : styles.link

  return (
    <div className={styles.download}>
      <button
        type="button"
        className={buttonClassName}
        aria-disabled={busy || undefined}
        aria-busy={busy || undefined}
        onClick={() => void download()}
      >
        {busy ? 'Preparing the download' : children}
      </button>
      {message && <Alert>{message}</Alert>}
    </div>
  )
}
