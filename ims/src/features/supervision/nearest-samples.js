// The source accepts tonnes with at most three decimal places. Compare integer kilograms to keep
// points exactly on the 35% boundary from crossing it through floating-point subtraction.
export const anomalyThreshold = 0.35
export const anomalyVersion = 'knn-1.0-demo'

export function nearestSamples(batch, batches) {
  const kg = Math.round(batch.amount * 1000)
  const distances = batches
    .filter((row) => row.date < batch.date && row.code === batch.code && row.received != null)
    .map((row) => Math.abs(Math.round(row.amount * 1000) - kg))
    .sort((a, b) => a - b)
  const score = distances.length >= 3 && kg > 0 ? distances[2] / kg : null
  return { peers: distances.length, score }
}
