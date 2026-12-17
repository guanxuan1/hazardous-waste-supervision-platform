// Model outlines wind clockwise in screen coordinates. Inner loops cut out the aperture.
type Point = [number, number]
type Shape = Point[][]
export const pin: Shape = [
  [
    [-1.5, -4.5],
    [1.5, -4.5],
    [1.5, -3.5],
    [2.5, -3.5],
    [2.5, -2.5],
    [3.5, -2.5],
    [3.5, 0.5],
    [2.5, 0.5],
    [2.5, 1.5],
    [1.5, 1.5],
    [1.5, 2.5],
    [0.5, 2.5],
    [0.5, 3.8],
    [-0.5, 3.8],
    [-0.5, 2.5],
    [-1.5, 2.5],
    [-1.5, 1.5],
    [-2.5, 1.5],
    [-2.5, 0.5],
    [-3.5, 0.5],
    [-3.5, -2.5],
    [-2.5, -2.5],
    [-2.5, -3.5],
    [-1.5, -3.5],
  ],
  [
    [-1.5, -2.5],
    [-1.5, 0.5],
    [1.5, 0.5],
    [1.5, -2.5],
  ],
]
export const arrow: Shape = [
  [
    [-2, -4],
    [4, -4],
    [4, 2],
    [2, 2],
    [2, -1],
    [1, -1],
    [1, 0],
    [0, 0],
    [0, 1],
    [-1, 1],
    [-1, 2],
    [-2, 2],
    [-2, 3],
    [-3, 3],
    [-3, 4],
    [-5, 4],
    [-5, 2],
    [-4, 2],
    [-4, 1],
    [-3, 1],
    [-3, 0],
    [-2, 0],
    [-2, -1],
    [-1, -1],
    [-1, -2],
    [-2, -2],
  ],
]

type Vertex = { x: number; y: number; z: number }
function contour(path: Path2D, vertices: Vertex[]) {
  path.moveTo(vertices[0].x, vertices[0].y)
  for (let i = 1; i < vertices.length; i++) path.lineTo(vertices[i].x, vertices[i].y)
  path.closePath()
}

export function prism(canvas: HTMLCanvasElement, shape: Shape) {
  const ctx = canvas.getContext('2d')!
  const resize = () => {
    const size = Math.ceil(canvas.clientWidth * Math.min(window.devicePixelRatio || 1, 2))
    if (canvas.width !== size || canvas.height !== size) canvas.width = canvas.height = size
  }
  resize()
  // Rotate extruded outlines around their local up and right axes, then project with a long lens.
  function draw(yaw: number, pitch: number, lift: number) {
    const sx = Math.sin(pitch),
      cx = Math.cos(pitch),
      sy = Math.sin(yaw),
      cy = Math.cos(yaw)
    const project = ([x, y]: Point, depth: number): Vertex => {
      const z = depth * cy - x * sy
      const distance = z * cx + y * sx
      const k = 38 / (38 - distance)
      return { x: (x * cy + depth * sy) * k, y: (y * cx - z * sx) * k, z: distance }
    }
    const unit = canvas.width / 12.4
    ctx.setTransform(unit, 0, 0, unit, canvas.width / 2, canvas.height / 2 + lift * unit)
    ctx.clearRect(-8, -8, 16, 16)
    const face = new Path2D()
    const edges: { polygon: Vertex[]; light: number; depth: number }[] = []
    const half = shape === pin ? 0.73 : 0.89
    for (const loop of shape) {
      const front = loop.map((point) => project(point, half))
      const back = loop.map((point) => project(point, -half))
      contour(face, cy > 0 ? front : back)
      for (let i = 0; i < front.length; i++) {
        const j = (i + 1) % front.length
        const a = front[i],
          b = front[j],
          c = back[j],
          d = back[i]
        const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
        if (cross >= 0) continue
        const light = (b.x - a.x) / Math.max(0.01, Math.hypot(b.y - a.y, b.x - a.x))
        edges.push({ polygon: [a, b, c, d], light, depth: a.z + b.z + c.z + d.z })
      }
    }

    // Simulated studio lighting. The reflected dark horizon moves with the viewing angle.
    function silver(angle: number, brightness: number) {
      const gradient = ctx.createLinearGradient(-angle, -4.6, angle, 4.6)
      const horizon = Math.max(0.21, Math.min(0.65, 0.47 + 0.16 * Math.sin(yaw * 2) + pitch * 0.19))
      const tinted = (r: number, g: number, b: number) =>
        `rgb(${r * brightness},${g * brightness},${b * brightness})`
      gradient.addColorStop(0, tinted(228, 237, 249))
      gradient.addColorStop(horizon - 0.18, tinted(209, 222, 240))
      gradient.addColorStop(horizon - 0.04, tinted(165, 177, 197))
      gradient.addColorStop(horizon, tinted(122, 130, 147))
      gradient.addColorStop(horizon + 0.08, tinted(207, 212, 225))
      gradient.addColorStop(horizon + 0.32, tinted(224, 219, 225))
      gradient.addColorStop(1, tinted(193, 206, 228))
      return gradient
    }
    ctx.lineJoin = 'round'
    ctx.lineWidth = 0.033
    for (const { polygon, light } of edges.sort((a, b) => a.depth - b.depth)) {
      const side = new Path2D()
      contour(side, polygon)
      ctx.fillStyle = light > 0.7 ? '#fbfaff' : light < -0.7 ? '#818da7' : silver(-1.4, 0.84 + light * 0.12)
      ctx.fill(side)
      ctx.strokeStyle = 'rgba(255,255,255,.68)'
      ctx.stroke(side)
    }
    ctx.globalAlpha = 0.91
    ctx.fillStyle = silver(0.8 * sy, 1.015)
    ctx.fill(face, 'evenodd')
    ctx.globalAlpha = 1
    ctx.strokeStyle = 'rgba(255,255,255,.9)'
    ctx.lineWidth = 0.045
    ctx.stroke(face)
  }
  return { resize, draw }
}
