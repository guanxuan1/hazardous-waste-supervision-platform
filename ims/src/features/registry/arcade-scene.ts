import * as T from 'three'

const vertex = `
uniform float time, focus, hover;
uniform vec2 mouse;
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vView;
void main() {
  vec3 p = position;
  vUv = uv;
  float wave = sin(time * 1.1 + uv.x * 4.0 + uv.y * 1.7) * 0.012;
  p.z += wave + hover * 0.045 + (uv.x - 0.5) * mouse.x * 0.05;
  p.y += (uv.x - 0.5) * (0.018 * mouse.y - 0.03);
  vec4 eye = modelViewMatrix * vec4(p, 1.0);
  vView = -eye.xyz;
  vNormal = normalize(normalMatrix * vec3(wave, -0.018, 1.0));
  gl_Position = projectionMatrix * eye;
}`

const fragment = `
uniform float time, focus, hover, side, reflection;
uniform vec3 color;
uniform sampler2D image;
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vView;
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float roundedBox(vec2 uv) {
  vec2 q = abs(uv - 0.5) - vec2(0.5, 0.5) + 0.062;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.062;
}
void main() {
  float edge = -roundedBox(vUv);
  if (edge <= 0.0) discard;
  vec3 n = normalize(vNormal);
  vec3 v = normalize(vView);
  float fresnel = pow(1.0 - abs(dot(n, v)), 2.6);
  float flute = 0.5 + 0.5 * sin(vUv.x * 138.0);
  float sweep = smoothstep(0.75, 1.0, cos(vUv.x * 5.5 + time * 0.45 + vUv.y * 2.0));
  vec2 uv = (vUv - 0.5) * (1.0 - 0.055 * hover) + 0.5;
  uv.x += flute * 0.0018 + (vUv.x - 0.5) * fresnel * 0.018;
  vec3 picture = texture2D(image, clamp(uv, 0.002, 0.998)).rgb;
  float vignette = 1.0 - smoothstep(0.36, 0.78, length((vUv - 0.5) * vec2(0.88, 1.0)));
  picture *= 0.58 + 0.42 * vignette;
  float band = 1.0 - smoothstep(0.0, 0.035, edge);
  vec3 rim = color * (0.22 + 0.68 * fresnel + 0.24 * sweep);
  vec3 c = picture * (0.18 + 0.82 * focus) + color * 0.045;
  c += rim * band * (0.55 + 0.45 * focus);
  c += vec3(0.52, 0.42, 1.0) * exp(-abs(edge - 0.004) * 150.0) * (0.1 + 0.42 * focus);
  c += vec3(0.24, 0.18, 0.48) * flute * (0.018 + 0.045 * fresnel);
  c += hash(gl_FragCoord.xy) * 0.012;
  float alpha = 1.0 - reflection * 0.58;
  gl_FragColor = vec4(c * (1.0 - reflection * 0.42), alpha);
}`

const backgroundVertex = 'varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}'
const backgroundFragment = `
uniform float time;
varying vec2 st;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 f=fract(p),i=floor(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
void main(){
  vec2 p=st-vec2(.5,.42);
  float flow=noise(p*4.+vec2(time*.035,-time*.02));
  float glow=exp(-length(p*vec2(1.25,1.9))*3.1)*(.17+.12*flow);
  float horizon=exp(-abs(st.y-.52)*22.)*.11;
  float grid=step(.985,fract((st.x+st.y*.16)*42.))*step(st.y,.56)*.035;
  vec3 c=vec3(.008,.009,.018)+vec3(.16,.075,.42)*glow+vec3(.11,.05,.27)*horizon+vec3(.17,.1,.36)*grid;
  c*=1.-.55*smoothstep(.25,.9,length((st-.5)*vec2(1.,1.2)));
  gl_FragColor=vec4(c,1.);
}`

function textures(rows: { image: string }[]) {
  const loader = new T.TextureLoader()
  const cache = new Map<string, T.Texture>()
  return rows.map((row) => {
    let texture = cache.get(row.image)
    if (!texture) {
      texture = loader.load(row.image)
      texture.colorSpace = T.SRGBColorSpace
      texture.anisotropy = 2
      cache.set(row.image, texture)
    }
    return texture
  })
}

export interface ArcadeScene {
  move(value: number, immediate?: boolean): void
  position(): number
  resize(width: number, height: number): void
  dispose(): void
}

export function createArcadeScene(
  canvas: HTMLCanvasElement,
  rows: { name: string; status: string; tone?: string; image: string }[],
  count: number,
  onPick: (index: number) => void,
  onIndex: (index: number) => void,
): ArcadeScene | null {
  const renderer = new T.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: false })
  renderer.autoClear = false
  renderer.outputColorSpace = T.SRGBColorSpace
  const world = new T.Scene()
  const cards = new T.Scene()
  cards.background = null
  const camera = new T.PerspectiveCamera(36, 1, 0.1, 60)
  const background = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: { time: { value: 0 } },
      vertexShader: backgroundVertex,
      fragmentShader: backgroundFragment,
      depthTest: false,
      depthWrite: false,
    }),
  )
  background.frustumCulled = false
  world.add(background)
  const screenCamera = new T.Camera()
  const photos = textures(rows)
  const colors = rows.map((row) => new T.Color(row.tone === 'teal' ? '#34d5d0' : row.tone === 'amber' ? '#ffc069' : row.tone === 'blue' ? '#6bb4ff' : '#a46cff').convertLinearToSRGB())
  const geometry = new T.PlaneGeometry(1, 1, 24, 12)
  const step = (Math.PI * 2) / Math.max(6, count)
  const meshes = rows.map((row, index) => {
    const material = new T.ShaderMaterial({
      uniforms: {
        time: { value: 0 },
        focus: { value: 0 },
        hover: { value: 0 },
        side: { value: 0 },
        reflection: { value: 0 },
        color: { value: colors[index] },
        image: { value: photos[index] },
      },
      vertexShader: vertex,
      fragmentShader: fragment,
      transparent: true,
      depthWrite: true,
    })
    const mesh = new T.Mesh(geometry, material)
    mesh.userData.index = index
    mesh.renderOrder = 10
    cards.add(mesh)
    return mesh
  })
  const raycaster = new T.Raycaster()
  const pointer = new T.Vector2(2, 2)
  let destination = 0
  let position = 0
  let velocity = 0
  let dragging = false
  let reduced = false
  let hover = -1
  let frame = 0
  let last = performance.now()
  let time = 0
  const axis = new T.Vector3()
  const direction = new T.Vector3()

  function render(now: number) {
    const delta = Math.min(0.1, Math.max(0.001, (now - last) / 1000))
    last = now
    time += delta
    const smoothing = reduced ? 1 : 1 - Math.pow(0.001, delta)
    const before = position
    position += (destination - position) * smoothing
    velocity = velocity * Math.pow(0.002, delta) + (position - before) * 0.62
    if (!dragging && Math.abs(destination - position) < 0.00005) position = destination
    const angle = position * step
    camera.rotation.y = angle
    camera.position.set(8.4 * Math.sin(angle) + pointer.x * 0.1, pointer.y * 0.06, 8.4 * Math.cos(angle))
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    background.material.uniforms.time.value = time
    const count = meshes.length
    for (const mesh of meshes) {
      const index = mesh.userData.index as number
      const distance = index - position - count * Math.round((index - position) / count)
      const visible = Math.abs(distance) < 2.75
      mesh.visible = visible
      if (!visible) continue
      const a = distance * step
      mesh.position.set(5.2 * Math.sin(a), -distance * 0.52, 5.2 * Math.cos(a))
      mesh.rotation.y = a
      mesh.scale.set(2.12, 2.05, 1)
      const focus = 1 - Math.min(1, Math.max(0, (Math.abs(distance) - 0.2) / 2.0))
      const uniforms = mesh.material.uniforms
      uniforms.time.value = time
      uniforms.focus.value = focus
      uniforms.hover.value += (Number(index === hover) - uniforms.hover.value) * (reduced ? 1 : 0.08)
      axis.set(1, 0, 0).applyQuaternion(mesh.quaternion)
      uniforms.side.value = Math.max(-1, Math.min(1, -direction.subVectors(camera.position, mesh.position).normalize().dot(axis)))
      uniforms.reflection.value = 0
    }
    renderer.setRenderTarget(null)
    renderer.clear()
    renderer.render(world, screenCamera)
    renderer.render(cards, camera)
    frame = requestAnimationFrame(render)
  }

  const pick = (x: number, y: number) => {
    const bounds = canvas.getBoundingClientRect()
    pointer.set(((x - bounds.left) / bounds.width) * 2 - 1, 1 - ((y - bounds.top) / bounds.height) * 2)
    raycaster.setFromCamera(pointer, camera)
    for (const hit of raycaster.intersectObjects(meshes.filter((mesh) => mesh.visible), false)) {
      if (Math.min(hit.uv?.x ?? 0, 1 - (hit.uv?.x ?? 0), hit.uv?.y ?? 0, 1 - (hit.uv?.y ?? 0)) > 0.004)
        return hit.object.userData.index as number
    }
    return -1
  }

  const down = (event: PointerEvent) => {
    dragging = true
    canvas.setPointerCapture(event.pointerId)
    canvas.dataset.pointerX = String(event.clientX)
  }
  const move = (event: PointerEvent) => {
    hover = pick(event.clientX, event.clientY)
    if (!dragging) return
    const previous = Number(canvas.dataset.pointerX ?? event.clientX)
    const delta = event.clientX - previous
    canvas.dataset.pointerX = String(event.clientX)
    if (delta) {
      destination -= (delta / Math.max(1, canvas.clientWidth)) * count * 0.62
      velocity = -delta * 0.004
    }
  }
  const up = (event: PointerEvent) => {
    if (!dragging) return
    dragging = false
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId)
    const momentum = Math.max(-2.4, Math.min(2.4, -velocity * 1.7))
    destination = Math.round(destination + momentum)
    queueMicrotask(() => onIndex(Math.round(destination)))
  }
  const wheel = (event: WheelEvent) => {
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
    if (Math.abs(delta) < 4) return
    event.preventDefault()
    destination += Math.sign(delta)
    queueMicrotask(() => onIndex(Math.round(destination)))
  }
  const leave = () => {
    hover = -1
    pointer.set(0, 0)
  }
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const sync = () => { reduced = motion.matches }
  sync()
  motion.addEventListener('change', sync)
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', up)
  canvas.addEventListener('pointerleave', leave)
  canvas.addEventListener('wheel', wheel, { passive: false })
  canvas.addEventListener('click', (event) => {
    const picked = pick(event.clientX, event.clientY)
    if (picked >= 0 && Math.abs(destination - position) < 0.2) onPick(picked)
  })

  const resize = (width: number, height: number) => {
    const density = Math.min(devicePixelRatio, 1.5, Math.sqrt(1500000 / Math.max(1, width * height)))
    renderer.setSize(Math.round(width * density), Math.round(height * density), false)
    camera.aspect = width / Math.max(1, height)
    camera.fov = camera.aspect < 0.93 ? 46 : 36
    camera.updateProjectionMatrix()
  }
  frame = requestAnimationFrame(render)

  return {
    move(value, immediate = false) {
      destination = value
      if (immediate) {
        position = value
        velocity = 0
      }
    },
    position: () => position,
    resize,
    dispose() {
      cancelAnimationFrame(frame)
      motion.removeEventListener('change', sync)
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
      canvas.removeEventListener('pointerleave', leave)
      canvas.removeEventListener('wheel', wheel)
      for (const mesh of meshes) mesh.material.dispose()
      for (const photo of photos) photo.dispose()
      geometry.dispose()
      background.geometry.dispose()
      background.material.dispose()
      renderer.dispose()
    },
  }
}
