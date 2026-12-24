import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from '../../shared/api/client'
import type { TypingSubmission } from '../../shared/api/types'
import { countTypos } from '../../shared/typing/countTypos'
import { useKeystrokeCapture } from '../../shared/typing/useKeystrokeCapture'
import { genericErrorMessage } from '../../shared/ui/messages'

const notIssuedDetail = 'Sentence was not issued'
const notIssuedMessage = 'This sentence is no longer valid. Type this new one.'

type IssuedSentence = {
  sentence_id: number
  text: string
}

export function useTypingCheck<Sentence extends IssuedSentence>(
  fetchSentence: () => Promise<Sentence>,
  handleLoadError?: (error: unknown) => boolean,
) {
  const inputRef = useRef<HTMLInputElement>(null)

  const [sentence, setSentence] = useState<Sentence | null>(null)
  const [loadError, setLoadError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [alertMessage, setAlertMessage] = useState<string>()
  const [typoLimitHit, setTypoLimitHit] = useState(false)

  const text = sentence?.text ?? ''
  const { typedText, events, isComplete, inputProps, reset } = useKeystrokeCapture(text)

  const loadSentence = useCallback(
    () =>
      fetchSentence().then(
        (nextSentence) => {
          setSentence(nextSentence)
          return true
        },
        (error: unknown) => {
          if (!handleLoadError?.(error)) {
            setSentence(null)
            setLoadError(
              error instanceof ApiError && error.status === 429
                ? error.detail
                : 'Could not load the sentence.',
            )
          }

          return false
        },
      ),
    [fetchSentence, handleLoadError],
  )

  useEffect(() => {
    void loadSentence()
  }, [loadSentence])

  useEffect(() => {
    inputRef.current?.focus()
  }, [sentence])

  function retryLoad() {
    setLoadError(undefined)
    reset()
    void loadSentence()
  }

  function restart(message: string) {
    setAlertMessage(message)
    reset()
    inputRef.current?.focus()
  }

  function rejectTypos(message: string) {
    setTypoLimitHit(true)
    restart(message)
  }

  async function loadNewSentence(message: string) {
    if (await loadSentence()) {
      restart(message)
    }
  }

  async function submit(send: (submission: TypingSubmission) => Promise<void>) {
    if (!sentence || !isComplete || busy) {
      return
    }

    setBusy(true)
    setAlertMessage(undefined)
    setTypoLimitHit(false)

    try {
      await send({ sentence_id: sentence.sentence_id, typed_text: typedText, events })
    } catch (error) {
      if (error instanceof ApiError && error.status === 422) {
        restart(error.detail)
      } else if (error instanceof ApiError && error.status === 410) {
        await loadNewSentence(error.detail)
      } else if (
        error instanceof ApiError &&
        error.status === 400 &&
        error.detail === notIssuedDetail
      ) {
        await loadNewSentence(notIssuedMessage)
      } else if (error instanceof ApiError && error.status === 429) {
        retryLoad()
      } else {
        setAlertMessage(genericErrorMessage)
      }
    }

    setBusy(false)
  }

  return {
    sentence,
    loadError,
    busy,
    alertMessage,
    typoLimitHit,
    inputRef,
    inputProps,
    typedText,
    isComplete,
    typos: countTypos(typedText, text.slice(0, typedText.length)),
    retryLoad,
    rejectTypos,
    loadNewSentence,
    showAlert: setAlertMessage,
    submit,
  }
}
