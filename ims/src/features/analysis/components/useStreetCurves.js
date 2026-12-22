import { useEffect, useState } from 'react'
import { points } from '../../logistics/domain/roadNetwork.js'

const index = new Map(points.map((point, i) => [point, i]))
const unchanged = (points) => points
function tracer(curves) {
  return (path) => {
    const line = []
    path.forEach((point, i) => {
      if (i) {
        const a = index.get(path[i - 1]),
          b = index.get(point)
        const segment = curves[Math.min(a, b) + '-' + Math.max(a, b)]
        if (segment) line.push(...(a < b ? segment : [...segment].reverse()))
      }
      line.push(point)
    })
    return line
  }
}

export async function loadStreetCurves() {
  const url = '/assets/dongguan-lines.js'
  const module = await import(/* @vite-ignore */ url)
  return tracer(module.default)
}

// Intermediate street geometry is display-only. Persisted plans still use the original route IDs.
export function useStreetCurves() {
  const [trace, set] = useState(() => unchanged)
  useEffect(() => {
    let active = true
    loadStreetCurves()
      .then((trace) => {
        if (active) set(() => trace)
      })
      .catch(() => {
        /* The base route still works with a missing optional asset. */
      })
    return () => {
      active = false
    }
  }, [])
  return trace
}
