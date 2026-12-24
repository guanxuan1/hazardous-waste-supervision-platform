import { memo, useEffect, useRef } from 'react'

// A surface of revolution, shaded with fine caustic bands, rendered once at high resolution.
export const WaterDrop = memo(function WaterDrop() {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    ctx.setTransform(3, 0, 0, 3, 0, 0)
    ctx.clearRect(0, 0, 160, 160)
    let seed = 713
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    ctx.globalCompositeOperation = 'lighter'
    for (let i = 0; i < 27500; i++) {
      const a = random() * Math.PI * 2
      const v = random() * Math.PI
      const t = (1 - Math.cos(v)) / 2
      const y = 6 + t * 127
      const r = 56 * Math.sin(v) * Math.pow(t, 0.58)
      const x = r * Math.cos(a)
      const z = Math.sin(a)
      const ridge = Math.pow((1 + Math.sin(31 * t + 3 * z + Math.cos(a) * 4 + 2 * Math.cos(t * 9))) / 2, 5)
      const rim = Math.pow(Math.abs(Math.cos(a)), 12)
      const light = Math.pow(Math.max(0, -Math.cos(a) * 0.81 + z * 0.57), 9)
      const spread = random() < 0.07 ? 12 : 1.2
      const size = 0.42 + random() ** 4 * 1.27
      ctx.fillStyle = z < 0 ? '#1260e9' : light > 0.4 || ridge > 0.85 ? '#a1fffd' : '#18efe1'
      ctx.globalAlpha = Math.min(
        0.95,
        (0.16 + 0.68 * ridge + 0.32 * rim + 0.52 * light) * (spread > 2 ? 0.47 : 1),
      )
      ctx.fillRect(80 + x + (random() - 0.5) * spread, y + (random() - 0.5) * spread, size, size)
    }
    for (let j = 0; j < 8; j++) {
      ctx.beginPath()
      ctx.globalAlpha = 0.7 - j * 0.08
      ctx.ellipse(80, 142, 10 + j * 8, 2 + j * 1.42, 0, 0, 2 * Math.PI)
      ctx.strokeStyle = '#53f6ff'
      ctx.lineWidth = j % 3 === 1 ? 0.85 : 0.38
      ctx.stroke()
    }
  }, [])
  return <canvas className="op-drop" ref={canvas} width={480} height={480} aria-hidden="true" />
})
