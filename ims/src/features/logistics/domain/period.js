// Times are local HH:mm pairs in an existing booking or a form option.
export function minutes(period) {
  const match = period?.match(/(\d{2}):(\d{2}).(\d{2}):(\d{2})/)
  if (!match) return null
  const [, a, b, c, d] = match.map(Number)
  const start = a * 60 + b,
    end = c * 60 + d
  return end > start ? [start, end] : null
}
