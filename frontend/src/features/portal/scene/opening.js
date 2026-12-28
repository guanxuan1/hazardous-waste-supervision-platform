// Opening particles and light trails adapted from the provided Active-Theory scenes.
import * as T from 'three'
import { crystal } from './crystal.js'
import { uniforms, assign, smooth, rng, noiseGL } from './common.js'

function makeDust(compact) {
  const n = compact ? 18000 : 56000,
    random = rng(42),
    g = new T.BufferGeometry()
  const p = new Float32Array(n * 3)
  for (let i = 0; i < p.length; i++) p[i] = random()
  g.setAttribute('position', new T.BufferAttribute(p, 3))
  const points = new T.Points(
    g,
    new T.ShaderMaterial({
      uniforms: uniforms({ progress: 0, time: 0, h: 640, angle: 0 }),
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader:
        noiseGL +
        `
      uniform float progress,time,h,angle;
      varying vec4 col;
      void main(){
        float s=position.x,r=position.y,j=position.z;
        float t=time*.23;
        float a=s*6.283185;
        float k=smoothstep(.05,.61,progress);
        float phase=floor(j*4.)*1.5708;
        float y=(r-.5)*12.;
        float rad=(1.56+.44*sin(y*.8+t))*(.55+.75*s)+j*.17;
        float b=y*.44+phase+angle+.25*sin(a*3.)+t;
        vec3 p=vec3(cos(b)*rad,y-7.55+progress*10.,sin(b)*rad);
        p.x+=sin(a)*.29;
        p.z+=cos(a)*.34;
        float wide=step(.86,j);
        p.xz*=1.+wide*3.;
        p.y+=wide*(s*4.-1.)+sin(a*9.+t)*.45+.35*sin(4.*r+t);
        float ring=(r*.85+.15)*6.8;
        float spin=a+ring*1.7+phase+k*2.+angle+t*.58;
        vec3 nebula=vec3(cos(spin)*ring,(j-.5)*.28*ring+.39*sin(3.*a+ring)+sin(spin*2.)*.77,sin(spin)*ring);
        nebula.y+=sin(spin+phase*.1)*ring*.39+.54*sin(r*15.+t);
        p=mix(p,nebula,k);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        float twinkle=pow(.5+.5*sin(time*1.47+j*756.+a),16.);
        float large=pow(fract(27.73*j),7.);
        float size=(.58+3.45*large+1.35*twinkle)*(.87+.36*cos(a));
        gl_PointSize=clamp(size*h/640.*10./max(1.,-mv.z),.8,8.);
        vec3 pigment=mix(vec3(.57,.9,.98),vec3(.78,.99,.47),s);
        pigment=mix(pigment,vec3(.29,.95,.79),.78*smoothstep(.09,.24,progress));
        pigment=mix(pigment,mix(vec3(.32,.76,.89),vec3(.84,.61,.93),smoothstep(.2,.83,j)),k);
        col=vec4(pigment,(.096+twinkle*.75+large*.44)*(.24+.76*r)*(1.14-k*.73));
      }`,
      fragmentShader: `varying vec4 col;
      void main(){
        vec2 p=gl_PointCoord-.5;
        float q=dot(p,p);
        if(q>.25)discard;
        gl_FragColor=vec4(col.rgb,col.a*(1.-smoothstep(.095,.25,q)));
      }`,
    }),
  )
  points.frustumCulled = false
  return points
}

function trails() {
  const geometry = new T.PlaneGeometry(1, 1, 40, 1)
  const positions = [],
    indices = []
  for (let i = 0; i < 72; i++) {
    const off = positions.length / 3
    for (let j = 0; j < geometry.attributes.position.count; j++) {
      positions.push(i, geometry.attributes.uv.getX(j), geometry.attributes.uv.getY(j))
    }
    indices.push(...Array.from(geometry.index.array, (x) => x + off))
  }
  geometry.dispose()
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setIndex(indices)
  const lines = new T.Mesh(
    g,
    new T.ShaderMaterial({
      side: T.DoubleSide,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      uniforms: uniforms({ time: 0, progress: 0, pointer: new T.Vector2() }),
      vertexShader: `
      uniform vec2 pointer;
      uniform float time,progress;
      varying vec2 v;
      void main(){
        v=position.yz;
        float k=position.x/71.;
        float t=position.y;
        float seed=fract(sin(389.421*position.x)*716.52);
        float a=k*6.+time*.44+.24*t+progress*4.;
        float radius=3.8+.58*sin(k*16.+time*.7);
        vec3 p=vec3(cos(a)*radius,sin(a*2.+time*.71)*.52+cos(a*5.+k*6.)*.38,sin(a)*radius-1.);
        p.x+=t*.66*sin(time+a)+pointer.x*.53;
        p.y+=t*.52*cos(time*.7)+seed*.17+.24+pointer.y*.72;
        p.y+=(v.y-.5)*.054;
        p.y+=progress*8.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
      fragmentShader: `
      varying vec2 v;
      void main(){
        float intensity=(.41*pow(v.x,1.48)+1.32*smoothstep(.917,.95,v.x))*(1.-smoothstep(.08,.5,abs(v.y-.5)));
        gl_FragColor=vec4(.77,.93,1.,intensity);
      }`,
    }),
  )
  lines.frustumCulled = false
  return lines
}

// Match both paths in the 100 × 100 viewBox of /assets/logo.svg.
function leafGeometry() {
  const leaf = new T.Shape()
  leaf.moveTo(9, 73)
  leaf.bezierCurveTo(-8, 41, 15, 3, 50, 3)
  leaf.bezierCurveTo(60, 3, 69, 6, 76, 11)
  leaf.quadraticCurveTo(79, 13, 75, 14)
  leaf.bezierCurveTo(48, 18, 27, 33, 19, 55)
  leaf.bezierCurveTo(36, 29, 67, 29, 92, 15)
  leaf.quadraticCurveTo(96, 13, 96, 18)
  leaf.bezierCurveTo(95, 49, 74, 69, 40, 68)
  leaf.bezierCurveTo(50, 57, 64, 49, 77, 36)
  leaf.bezierCurveTo(47, 50, 34, 68, 14, 75)
  leaf.quadraticCurveTo(11, 77, 9, 73)
  leaf.closePath()
  const wave = new T.Shape()
  wave.moveTo(16, 84)
  wave.bezierCurveTo(39, 70, 67, 86, 94, 50)
  wave.quadraticCurveTo(98, 45, 97, 52)
  wave.bezierCurveTo(95, 93, 47, 111, 16, 86)
  wave.quadraticCurveTo(15, 85, 16, 84)
  wave.closePath()
  const shape = new T.ExtrudeGeometry([leaf, wave], {
    depth: 6,
    curveSegments: 20,
    bevelEnabled: true,
    bevelSegments: 5,
    bevelSize: 0.9,
    bevelThickness: 1.5,
  })
  shape.center()
  shape.scale(0.015, 0.015, 0.015)
  shape.rotateX(Math.PI)
  return shape
}

export function createOpening(renderer, assets, compact) {
  const world = new T.Scene(),
    camera = new T.PerspectiveCamera(35.5, 2, 0.1, 64)
  world.background = new T.Color(0.026, 0.046, 0.058)
  const dust = makeDust(compact),
    lines = trails(),
    mark = new T.Group(),
    ribbon = new T.Group()
  const leaf = crystal(leafGeometry(), assets, 1)
  const frame = crystal(new T.TorusGeometry(0.99, 0.035, 14, 126), assets, 1)
  mark.add(leaf, frame)
  for (const side of [-1, 1]) {
    const pts = []
    for (let i = 0; i <= 100; i++) {
      const a = i * 0.037
      pts.push(new T.Vector3(side * (0.98 + 0.07 * a) * Math.cos(a), -a * 1.48, side * 0.95 * Math.sin(a)))
    }
    ribbon.add(crystal(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 100, 0.016, 8, false), assets, 1))
  }
  world.add(mark, dust, lines, ribbon)
  function render(out, state) {
    const { time, mouse, aspect, chapter, spin } = state
    const narrow = aspect <= 0.93
    const rise = smooth(0, 0.74, chapter),
      about = smooth(0.56, 1, chapter)
    const reveal = smooth(0.15, 2.2, time)
    const turn = rise * 2 * Math.PI + spin * (1 - about)
    camera.aspect = aspect
    camera.position.set(mouse.x * 0.18, mouse.y * 0.11, 10)
    camera.lookAt(0, 0, 0)
    camera.updateProjectionMatrix()
    const size = Math.min(1, aspect * 1.37)
    const scale = size * (0.81 + 0.07 * reveal - 0.23 * rise)
    // In portrait the emblem has to fit between the heading and the explanatory copy.
    const storySize = narrow
      ? T.MathUtils.clamp(2.28 * (1 - 385 / state.height), 0.62, 1.2)
      : Math.min(2.06, 1.53 * aspect)
    mark.scale.setScalar(T.MathUtils.lerp(scale, storySize, about))
    mark.position.y = T.MathUtils.lerp(
      0.19,
      narrow ? T.MathUtils.clamp(0.32 - 0.54 * aspect, -0.09, 0.07) : 0,
      about,
    )
    mark.rotation.set(
      -0.12 + 0.13 * mouse.y,
      turn +
        (1 - reveal) * (1 - about) * 2.2 +
        (mouse.x + Math.sin(time * 0.65)) * (0.18 - 0.13 * about) +
        about * (narrow ? 0.85 : 1.43),
      0.04,
    )
    ribbon.position.y = mark.position.y
    ribbon.rotation.y = mark.rotation.y
    ribbon.scale.setScalar(scale)
    ribbon.visible = about < 0.97
    for (const m of ribbon.children) assign(m.material.uniforms, { time, light: 0.68 * (1 - about) })
    assign(leaf.material.uniforms, { time, light: 1.12 - 0.62 * about })
    assign(frame.material.uniforms, { time, light: 1 - 0.41 * about })
    dust.position.y = -0.35 - 0.85 * about
    assign(dust.material.uniforms, { progress: rise * 0.84, h: out.height, time, angle: turn })
    lines.visible = rise < 0.68
    assign(lines.material.uniforms, { time, progress: rise, pointer: mouse })
    renderer.setRenderTarget(out)
    renderer.render(world, camera)
  }
  return {
    render,
    dispose() {
      world.traverse((node) => {
        node.geometry?.dispose()
        node.material?.dispose()
      })
    },
  }
}
