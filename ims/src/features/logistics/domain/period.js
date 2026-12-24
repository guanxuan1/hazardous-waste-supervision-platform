// Times are local HH:mm pairs in an existing booking or a form option.
export function minutes(period) {
  const match = period?.match(/([01]\d|2[0-3]):([0-5]\d)\s*[-–—~至]\s*([01]\d|2[0-3]):([0-5]\d)/)
  if (!match) return null
  const [, a, b, c, d] = match.map(Number)
  const start = a * 60 + b,
    end = c * 60 + d
  return end > start ? [start, end] : null
}
