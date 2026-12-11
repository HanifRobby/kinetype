export function countTypos(typed: string, expected: string): number {
  let previousRow = Array.from({ length: expected.length + 1 }, (_, index) => index)

  for (const [typedIndex, typedCharacter] of [...typed].entries()) {
    const currentRow = [typedIndex + 1]
    for (const [expectedIndex, expectedCharacter] of [...expected].entries()) {
      currentRow.push(
        Math.min(
          previousRow[expectedIndex + 1] + 1,
          currentRow[expectedIndex] + 1,
          previousRow[expectedIndex] + (typedCharacter === expectedCharacter ? 0 : 1),
        ),
      )
    }
    previousRow = currentRow
  }

  return previousRow[previousRow.length - 1]
}
