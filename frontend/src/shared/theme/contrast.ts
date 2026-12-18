function linearChannel(hex: string, start: number) {
  const value = parseInt(hex.slice(start, start + 2), 16) / 255

  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

function luminance(color: string) {
  return (
    0.2126 * linearChannel(color, 1) +
    0.7152 * linearChannel(color, 3) +
    0.0722 * linearChannel(color, 5)
  )
}

export function contrastRatio(first: string, second: string) {
  const [lighter, darker] = [luminance(first), luminance(second)].sort((a, b) => b - a)

  return (lighter + 0.05) / (darker + 0.05)
}
