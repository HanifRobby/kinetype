import { fireEvent, screen } from '@testing-library/react'
import { useLocation } from 'react-router'

export function LocationProbe() {
  const location = useLocation()
  return (
    <>
      <p>Now at {location.pathname}</p>
      <p>State {JSON.stringify(location.state)}</p>
    </>
  )
}

export function typeSentence(input: HTMLElement, text: string) {
  for (const [index, character] of [...text].entries()) {
    fireEvent.keyDown(input, { code: 'KeyA', key: character })
    fireEvent.change(input, { target: { value: text.slice(0, index + 1) } })
    fireEvent.keyUp(input, { code: 'KeyA', key: character })
  }
}

export async function typingInput() {
  return screen.findByLabelText('Type the sentence shown')
}
