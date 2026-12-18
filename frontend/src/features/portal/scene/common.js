import * as T from 'three'

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(x, a))
export const smooth = (a, b, x) => {
  x = clamp((x - a) / (b - a))
  return x * x * (3 - 2 * x)
}
export const follow = (k, dt) => 1 - Math.pow(1 - k, Math.min(0.1, dt) * 60)
export function rng(seed = 1993) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) | 0
    return (seed >>> 0) / 4294967296
  }
}
export const uniforms = (o) => Object.fromEntries(Object.entries(o).map(([k, value]) => [k, { value }]))
export const assign = (u, data) => {
  for (const key in data) if (u[key]) u[key].value = data[key]
}
export const tint = (hex) => new T.Color(hex).convertLinearToSRGB()
export const target = (width = 4, height = 4, depthBuffer = true) =>
  new T.WebGLRenderTarget(width, height, { depthBuffer })
export const texture = (path, repeat = false) => {
  const t = new T.TextureLoader().load(path)
  if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping
  return t
}
export async function geometry(name) {
  const result = await fetch('/assets/active/' + name + '.raw')
  if (!result.ok) throw Error('未能读取场景模型')
  const bytes = await result.arrayBuffer()
  const [n, m] = new Uint32Array(bytes, 0, 2)
  const g = new T.BufferGeometry()
  let i = 8
  function read(key, d) {
    g.setAttribute(key, new T.BufferAttribute(new Float32Array(bytes, i, n * d), d))
    i += n * d * 4
  }
  read('position', 3)
  if (m) {
    read('normal', 3)
    read('uv', 2)
    g.setIndex(new T.BufferAttribute(new Uint32Array(bytes, i, m), 1))
  } else read('randoms', name === 'flower' ? 3 : 4)
  g.computeBoundingBox()
  return g
}

export const noiseGL = `
float hash21(vec2 p) {
  vec3 p3=fract(p.xyx * vec3(.1031,.11369,.13787));
  p3+=dot(p3,p3.yzx+19.19);
  return fract((p3.x+p3.y)*p3.z);
}
float noise(vec2 p){
  vec2 f=fract(p),i=floor(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash21(i),hash21(i+vec2(1.,0.)),f.x),mix(hash21(i+vec2(0.,1.)),hash21(i+1.),f.x),f.y);
}
vec2 gradient(vec2 cell){
  float angle=hash21(cell)*6.2831853;
  return vec2(cos(angle),sin(angle));
}
float simplex(vec2 p){
  const float K=.36602540378, L=.2113248654;
  vec2 cell=floor(p+(p.x+p.y)*K);
  vec2 u=p-cell+(cell.x+cell.y)*L;
  vec2 step1=u.x>u.y ? vec2(1.,0.) : vec2(0.,1.);
  vec2 v=u-step1+L;
  vec2 w=u-1.+2.*L;
  vec3 weights=max(.5-vec3(dot(u,u),dot(v,v),dot(w,w)),0.);
  weights*=weights;
  return 70.*dot(weights*weights,vec3(dot(u,gradient(cell)),dot(v,gradient(cell+step1)),dot(w,gradient(cell+1.))));
}
float fbm(vec2 p){
  float a=.5,v=0.;
  for(int i=0;i<6;i++){v+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.71;a*=.5;}
  return v;
}
vec3 spectrum(float v){return .53+.47*cos(6.283185*(v+vec3(0.,.68,.36)));}
`
export function pass(renderer, fragment, inputs = {}) {
  const material = new T.ShaderMaterial({
    uniforms: uniforms(inputs),
    depthWrite: false,
    depthTest: false,
    vertexShader: 'varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: 'varying vec2 st;\n' + fragment,
  })
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), material)
  const camera = new T.Camera()
  quad.frustumCulled = false
  const draw = (out, bindings) => {
    assign(material.uniforms, bindings)
    renderer.setRenderTarget(out)
    renderer.render(quad, camera)
  }
  draw.dispose = () => {
    quad.geometry.dispose()
    material.dispose()
  }
  return draw
}
