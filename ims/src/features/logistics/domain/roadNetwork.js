// Local demonstration network. Edges share the road intersections on streets.svg.
// Each leg stores separate distance and travel time weights for the two route modes.
export const points = [
  [60, 237],
  [136, 252],
  [263, 267],
  [304, 263],
  [417, 216],
  [465, 223],
  [509, 238],
  [645, 205],
  [688, 166],
  [167, 317],
  [110, 323],
  [266, 141],
  [188, 192],
  [337, 125],
  [370, 146],
  [495, 115],
  [602, 111],
  [675, 315],
  [461, 332],
  [305, 302],
  [426, 291],
  [632, 280],
  [181, 139],
]
const roads = [
  [[0, 1, 2, 3, 4, 5, 6, 7, 8], 41],
  [[10, 9, 1, 12, 13], 25],
  [[22, 12, 11, 14, 15, 16, 7, 17], 31],
  [[19, 3, 14], 19],
  // The simulated ring road is longer but faster than the local streets.
  [[15, 6, 18, 17], 50],
  [[11, 2, 19, 20, 21, 7], 16],
  [[22, 11], 21],
]
const graph = points.map(() => [])
for (const [path, speed] of roads)
  path.slice(1).forEach((end, i) => {
    const start = path[i],
      u = points[start],
      v = points[end]
    const km = Math.hypot(u[0] - v[0], u[1] - v[1]) * 0.034
    const mins = (km * 60) / speed
    graph[start].push({ next: end, km, mins })
    graph[end].push({ next: start, km, mins })
  })

export function shortest(start, end, metric) {
  const costs = points.map(() => Infinity),
    seen = new Set(),
    prev = []
  costs[start] = 0
  while (!seen.has(end)) {
    const here = points.reduce(
      (best, _, i) => (!seen.has(i) && (best < 0 || costs[i] < costs[best]) ? i : best),
      -1,
    )
    if (here < 0 || !isFinite(costs[here])) throw Error('路线不可达')
    seen.add(here)
    for (const edge of graph[here]) {
      const candidate = costs[here] + edge[metric]
      if (candidate < costs[edge.next]) {
        prev[edge.next] = { ...edge, from: here }
        costs[edge.next] = candidate
      }
    }
  }
  const via = [end]
  let km = 0,
    mins = 0
  while (via[0] !== start) {
    const leg = prev[via[0]]
    km += leg.km
    mins += leg.mins
    via.unshift(leg.from)
  }
  return { km, mins, via }
}
