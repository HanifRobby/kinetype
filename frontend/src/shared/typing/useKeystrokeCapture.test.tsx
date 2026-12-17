import { createEvent, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useKeystrokeCapture } from './useKeystrokeCapture'

const sentence = 'the quick'

function CaptureHarness() {
  const { typedText, events, isComplete, inputProps, reset } = useKeystrokeCapture(sentence)

  return (
    <>
      <input aria-label="Type the sentence shown" {...inputProps} />
      <output>{JSON.stringify({ typedText, events, isComplete })}</output>
      <button type="button" onClick={reset}>
        Reset
      </button>
    </>
  )
}

function capturedState() {
  return JSON.parse(screen.getByRole('status').textContent ?? '')
}

function renderCapture() {
  render(<CaptureHarness />)
  return screen.getByLabelText('Type the sentence shown')
}

function fireKey(
  input: HTMLElement,
  type: 'keyDown' | 'keyUp',
  code: string,
  key: string,
  timeStamp: number,
  repeat = false,
) {
  const event = createEvent[type](input, { code, key, repeat })
  Object.defineProperty(event, 'timeStamp', { value: timeStamp })
  fireEvent(input, event)
}

describe('useKeystrokeCapture', () => {
  it('records one event per key with down and up', () => {
    const input = renderCapture()

    fireKey(input, 'keyDown', 'KeyT', 't', 1000)
    fireEvent.change(input, { target: { value: 't' } })
    fireKey(input, 'keyDown', 'KeyH', 'h', 1080)
    fireKey(input, 'keyUp', 'KeyT', 't', 1100)
    fireEvent.change(input, { target: { value: 'th' } })
    fireKey(input, 'keyUp', 'KeyH', 'h', 1150)

    expect(capturedState().typedText).toBe('th')
    expect(capturedState().events).toEqual([
      { code: 'KeyT', key: 't', down: 0, up: 100 },
      { code: 'KeyH', key: 'h', down: 80, up: 150 },
    ])
    expect(capturedState().isComplete).toBe(false)
  })

  it('ignores auto-repeat keydown', () => {
    const input = renderCapture()

    fireKey(input, 'keyDown', 'KeyE', 'e', 2000)
    fireKey(input, 'keyDown', 'KeyE', 'e', 2500, true)
    fireKey(input, 'keyDown', 'KeyE', 'e', 2530, true)
    fireKey(input, 'keyUp', 'KeyE', 'e', 2600)

    expect(capturedState().events).toEqual([{ code: 'KeyE', key: 'e', down: 0, up: 600 }])
  })

  it('prevents the character of an auto-repeat keydown so text and events stay in step', () => {
    const input = renderCapture()
    const firstPress = createEvent.keyDown(input, { code: 'KeyE', key: 'e' })
    const repeatPress = createEvent.keyDown(input, { code: 'KeyE', key: 'e', repeat: true })

    fireEvent(input, firstPress)
    fireEvent(input, repeatPress)

    expect(firstPress.defaultPrevented).toBe(false)
    expect(repeatPress.defaultPrevented).toBe(true)
    expect(capturedState().events).toHaveLength(1)
  })

  it('blocks paste', () => {
    const input = renderCapture()

    expect(fireEvent.paste(input)).toBe(false)
    expect(fireEvent.drop(input)).toBe(false)

    fireEvent.input(input, { target: { value: sentence }, inputType: 'insertFromPaste' })
    expect(capturedState().typedText).toBe('')

    fireEvent.change(input, { target: { value: sentence } })
    expect(capturedState().typedText).toBe('')
    expect(capturedState().isComplete).toBe(false)
    expect(input).toHaveAttribute('autocomplete', 'off')
    expect(input).toHaveAttribute('spellcheck', 'false')
  })

  it('prevents the default drop action', () => {
    const input = renderCapture()
    const drop = createEvent.drop(input)

    fireEvent(input, drop)

    expect(drop.defaultPrevented).toBe(true)
  })

  it('ignores text longer than the sentence', () => {
    const input = renderCapture()

    for (const index of [...sentence].keys()) {
      fireEvent.change(input, { target: { value: sentence.slice(0, index + 1) } })
    }
    fireEvent.change(input, { target: { value: `${sentence}x` } })

    expect(capturedState().typedText).toBe(sentence)
  })

  it('ignores a one-character paste', () => {
    const input = renderCapture()

    fireEvent.input(input, { target: { value: 't' }, inputType: 'insertFromPaste' })

    expect(capturedState().typedText).toBe('')
  })

  it('ignores a keyup with no matching keydown', () => {
    const input = renderCapture()

    fireKey(input, 'keyUp', 'KeyQ', 'q', 900)
    fireKey(input, 'keyDown', 'KeyT', 't', 1000)
    fireKey(input, 'keyUp', 'KeyH', 'h', 1050)

    expect(capturedState().events).toEqual([{ code: 'KeyT', key: 't', down: 0, up: 0 }])
  })

  it('closes open events on blur with up equal to down', () => {
    const input = renderCapture()

    fireKey(input, 'keyDown', 'KeyT', 't', 1000)
    fireKey(input, 'keyDown', 'ShiftLeft', 'Shift', 1040)
    fireKey(input, 'keyUp', 'KeyT', 't', 1090)
    fireEvent.blur(input)
    fireKey(input, 'keyUp', 'ShiftLeft', 'Shift', 1300)

    expect(capturedState().events).toEqual([
      { code: 'KeyT', key: 't', down: 0, up: 90 },
      { code: 'ShiftLeft', key: 'Shift', down: 40, up: 40 },
    ])
  })

  it('is complete at sentence length and reset clears text and events', () => {
    const input = renderCapture()

    for (const [index, character] of [...sentence].entries()) {
      fireKey(input, 'keyDown', 'KeyA', character, 1000 + index * 50)
      fireEvent.change(input, { target: { value: sentence.slice(0, index + 1) } })
    }
    expect(capturedState().isComplete).toBe(true)
    expect(capturedState().events).toHaveLength(sentence.length)

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    expect(capturedState().typedText).toBe('')
    expect(capturedState().events).toEqual([])

    fireKey(input, 'keyDown', 'KeyT', 't', 9000)
    expect(capturedState().events[0].down).toBe(0)
  })
})
