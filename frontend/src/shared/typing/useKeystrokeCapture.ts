import {
  useRef,
  useState,
  type ChangeEvent,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type SyntheticEvent,
} from 'react'
import type { KeyEvent } from '../api/types'

export function useKeystrokeCapture(sentence: string) {
  const [typedText, setTypedText] = useState('')
  const [events, setEvents] = useState<KeyEvent[]>([])
  const recordedEvents = useRef<KeyEvent[]>([])
  const startTime = useRef<number | null>(null)
  const openEventIndexByCode = useRef(new Map<string, number>())

  function recordEvents(nextEvents: KeyEvent[]) {
    recordedEvents.current = nextEvents
    setEvents(nextEvents)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.repeat) {
      event.preventDefault()
      return
    }

    startTime.current ??= event.timeStamp
    const down = event.timeStamp - startTime.current
    openEventIndexByCode.current.set(event.code, recordedEvents.current.length)
    recordEvents([...recordedEvents.current, { code: event.code, key: event.key, down, up: down }])
  }

  function handleKeyUp(event: KeyboardEvent<HTMLInputElement>) {
    const index = openEventIndexByCode.current.get(event.code)
    if (index === undefined || startTime.current === null) {
      return
    }

    openEventIndexByCode.current.delete(event.code)
    const up = event.timeStamp - startTime.current
    recordEvents(
      recordedEvents.current.map((keyEvent, eventIndex) =>
        eventIndex === index ? { ...keyEvent, up: Math.max(up, keyEvent.down) } : keyEvent,
      ),
    )
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const inputType = (event.nativeEvent as InputEvent).inputType ?? ''
    const nextText = event.target.value
    if (
      inputType.startsWith('insertFrom') ||
      nextText.length > typedText.length + 1 ||
      nextText.length > sentence.length
    ) {
      return
    }

    setTypedText(nextText)
  }

  function blockTransfer(event: SyntheticEvent) {
    event.preventDefault()
  }

  function reset() {
    startTime.current = null
    openEventIndexByCode.current.clear()
    setTypedText('')
    recordEvents([])
  }

  const inputProps: InputHTMLAttributes<HTMLInputElement> = {
    value: typedText,
    onChange: handleChange,
    onKeyDown: handleKeyDown,
    onKeyUp: handleKeyUp,
    onBlur: () => openEventIndexByCode.current.clear(),
    onPaste: blockTransfer,
    onDrop: blockTransfer,
    autoComplete: 'off',
    autoCorrect: 'off',
    autoCapitalize: 'off',
    spellCheck: false,
  }

  return {
    typedText,
    events,
    isComplete: typedText.length >= sentence.length,
    inputProps,
    reset,
  }
}
