import styles from './SentenceDisplay.module.css'

type SentenceDisplayProps = {
  sentence: string
  typedText: string
}

function characterState(index: number, expected: string, typedText: string) {
  if (index === typedText.length) {
    return 'current'
  }

  if (index > typedText.length) {
    return 'rest'
  }

  return typedText[index] === expected ? 'typed' : 'wrong'
}

export function SentenceDisplay({ sentence, typedText }: SentenceDisplayProps) {
  return (
    <p className={styles.sentence}>
      <span className={styles.readerText}>{sentence}</span>
      <span aria-hidden="true">
        {[...sentence].map((character, index) => {
          const state = characterState(index, character, typedText)
          return (
            <span key={index} data-state={state} className={styles[state]}>
              {character}
            </span>
          )
        })}
      </span>
    </p>
  )
}
