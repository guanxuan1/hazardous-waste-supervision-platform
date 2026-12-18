import * as T from 'three'
import { uniforms, assign, clamp, smooth, follow, pass, texture, target, tint, noiseGL } from './common.js'
import { particles, sculpture } from './crystal.js'

const vertex = `
  uniform float time,hover,side;
  uniform vec2 mouse;
  varying vec2 coords;
  varying vec3 N,V;
  void main(){
    vec3 p=position;
    coords=uv;
    float osc=sin(time*1.2+uv.x*3.9+uv.y*1.8)* .012;
    p.z+=osc+hover*.05+(uv.x-.5)*mouse.x*.055;
    p.y+=(uv.x-.5)*(.018*mouse.y-.034)*cos(side*1.8)+.004*sin(uv.x*4.+time*.65);
    vec4 eye=modelViewMatrix*vec4(p,1.);
    V=-eye.xyz;
    N=normalize(normalMatrix*vec3(osc,-.02,1.));
    gl_Position=projectionMatrix*eye;
  }`
const fragment =
  noiseGL +
  `
  varying vec2 coords;
  varying vec3 N,V;
  uniform vec2 resolution,ratio;
  uniform float time,hover,side,focus;
  uniform vec3 color;
  uniform sampler2D backdrop,normalMap,photo,letters,env;
  float outline(vec2 uv){
    vec2 q=abs(uv-.5)*ratio-ratio*.5+.069;
    return length(max(q,0.))+min(0.,max(q.x,q.y))-.069;
  }
  vec3 label(vec2 p,float shift){
    return vec3(texture2D(letters,p+vec2(shift,0.)).r,texture2D(letters,p).g,
                texture2D(letters,p-vec2(shift,0.)).b);
  }
  void main(){
    vec2 uv=coords;
    float edge=-outline(uv);
    if(edge<0.)discard;
    vec3 n=normalize(N);
    vec3 v=normalize(V);
    vec2 scratch=texture2D(normalMap,uv*1.25).xy-.5;
    float frost=.5*simplex(uv*vec2(14.,5.5)+time*.135);
    float fres=pow(1.-abs(dot(n,v)),2.7);
    float bevel=1.-smoothstep(.0,.021,edge);
    vec2 displace=(uv-.5)*(.05+bevel*.36+fres*.06)+scratch*(.012+bevel*.1);
    vec2 st=gl_FragCoord.xy/resolution-displace*.41+vec2(.012,.009)*frost;
    vec2 stepUV=(st-.5)*.012;
    vec3 glass=.36*texture2D(backdrop,st).rgb;
    glass+=.18*(texture2D(backdrop,st+stepUV).rgb+texture2D(backdrop,st-stepUV).rgb);
    glass+=.14*(texture2D(backdrop,st+stepUV*2.).rgb+texture2D(backdrop,st-stepUV*2.).rgb);
    vec2 media=(uv-.5)*vec2(min(1.,ratio.x/1.77778),min(1.,1.77778/ratio.x))*(1.-.085*hover)+.5;
    media+=displace*.2+vec2(.014*cos(time*.17),.012*sin(time*.25));
    vec3 img=texture2D(photo,media).rgb;
    float pulse=.94+.06*sin(time*2.+uv.x*5.);
    float l=dot(img,vec3(.23,.66,.11));
    vec3 lum=mix(img,vec3(l)*(.36+color),.43);
    float ground=1.-smoothstep(.13,.47,length((uv-.5-vec2(side*.32,0.))*vec2(.89,1.)));
    lum*=1.-.68*ground*focus;
    if(!gl_FrontFacing)lum*=.18;
    vec3 c=mix(vec3(.016,.029,.033),glass,.44-.215*ground*focus);
    c+=lum*mix(.13,.54+.13*hover,focus)*pulse;
    c+=color*(.023+.25*uv.x*(1.12-uv.y)+.054*focus)*(.45+.55*focus);
    c+=texture2D(env,reflect(-v,n).xy*.49+.5).rgb*(.024+fres*.13);
    c+=fres*vec3(.035,.056,.081);
    vec3 rim=mix(color,spectrum(frost*.3+uv.x*.78+time*.035),.24);
    float shine=smoothstep(.7,1.,cos(uv.x*6.+time*.48+uv.y*2.));
    c=mix(c,c*.72+rim*(.15+.22*shine)+.095*shine,bevel);
    c+=rim*exp(-abs(edge-.005)*380.)*(.21+.4*shine+.25*fres);
    c+=hash21(gl_FragCoord.xy)*.012;
    if(gl_FrontFacing && focus>.003){
      vec2 textUV=(uv-.5)*vec2(1.,1./ratio.x)*(ratio.x<1.3?.89:1.)+.5;
      textUV.x-=side*(.12-.08*abs(side))*(ratio.x<1.30?.67:1.);
      textUV.y+=side*(uv.x-.5)*.044;
      textUV+=scratch*.0013+displace*bevel*.45;
      float chroma=.00047+pow(abs(side),2.)*.002+(.0015+fres*.023)*abs(uv.x-.5);
      vec3 ink=label(textUV,chroma);
      c+=ink*mix(vec3(.96,1.,1.),color,.07)*(.86+.07*hover)*smoothstep(.12,.74,focus);
    }
    if(!gl_FrontFacing)c=mix(c,texture2D(backdrop,gl_FragCoord.xy/resolution).rgb,.68);
    gl_FragColor=vec4(c*(.72+.28*focus),1.);
  }`

// The type is part of the glass and follows the camera, including the side cards.
function makePlate(item, index, compact) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const ctx = canvas.getContext('2d')
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.fillStyle = 'white'
  ctx.font = '400 28px NB, monospace'
  ctx.fillText('0' + (index + 1) + '   /   ' + item.label, 512, 377)
  ctx.font = '500 ' + (item.name.length > 5 ? 92 : 109) + 'px "Microsoft YaHei","PingFang SC",sans-serif'
  ctx.fillText(item.name, 512, 502, 820)
  ctx.font = '400 30px "Microsoft YaHei","PingFang SC",sans-serif'
  ctx.fillText(item.detail, 512, 623)
  const plate = new T.CanvasTexture(canvas)
  plate.anisotropy = compact ? 1 : 4
  return plate
}

// Keep one complete turn of the helix. Recycle the farthest card behind the camera.
export function createGallery(renderer, assets, items, compact) {
  const background = target(),
    world = new T.Scene(),
    cards = new T.Scene()
  world.background = new T.Color(0.032, 0.049, 0.056)
  const camera = new T.PerspectiveCamera(35, 1, 0.1, 60)
  const geo = new T.PlaneGeometry(1, 1, 32, 14)
  const screen = pass(renderer, 'uniform sampler2D tex;void main(){gl_FragColor=texture2D(tex,st);}', {
    tex: background.texture,
  })
  const spine = sculpture(assets),
    flower = particles(assets, compact)
  world.add(spine.group, flower)
  const raycaster = new T.Raycaster(),
    resolution = new T.Vector2()
  const photos = new Map()
  const count = items.length
  let mobile = false
  const meshes = items.map((p, index) => {
    if (!photos.has(p.image)) photos.set(p.image, texture('/assets/' + p.image + '.png'))
    const material = new T.ShaderMaterial({
      uniforms: uniforms({
        resolution,
        ratio: new T.Vector2(1.53, 1),
        time: 0,
        hover: 0,
        mouse: null,
        side: 0,
        focus: 0,
        photo: photos.get(p.image),
        letters: makePlate(p, index, compact),
        color: tint(p.color),
        env: assets.env,
        backdrop: background.texture,
        normalMap: assets.normal,
      }),
      vertexShader: vertex,
      fragmentShader: fragment,
      side: T.DoubleSide,
    })
    const mesh = new T.Mesh(geo, material)
    mesh.userData = { index, hover: 0 }
    cards.add(mesh)
    return mesh
  })
  function pick(mouse) {
    raycaster.setFromCamera(mouse, camera)
    for (const hit of raycaster.intersectObjects(cards.children, false)) {
      const uv = hit.uv
      if (hit.object.visible && Math.min(uv.x, 1 - uv.x, uv.y, 1 - uv.y) > 0.002)
        return hit.object.userData.index
    }
    return -1
  }
  const axis = new T.Vector3(),
    pos = new T.Vector3()
  function render(out, s) {
    const { workProgress, delta, time, mouse, position: x } = s
    const step = T.MathUtils.degToRad(mobile ? 36 : 48)
    const drop = mobile ? 1.12 : 0.96
    const angle = x * step
    camera.rotation.y = angle
    camera.position.set(0, 0, 0)
    camera.translateZ(3.8 + (mobile ? Math.max(3.55, 2.48 / s.aspect) : Math.max(5.84, 6.5 / s.aspect)))
    camera.translateX(mouse.x * 0.11)
    camera.position.y = mouse.y * 0.065 - (mobile ? 0.29 : 0)
    camera.updateMatrixWorld()
    spine.update(s, 0)
    flower.position.y = (workProgress - 0.5) * 6
    assign(flower.material.uniforms, {
      uScroll: workProgress,
      uRotate: 0,
      time,
      pixels: resolution.y * (mobile ? 0.5 : 0.78),
    })
    renderer.setRenderTarget(background)
    renderer.render(world, camera)
    for (const mesh of meshes) {
      const entry = mesh.userData,
        i = entry.index
      const dist = i - x - count * Math.round((i - x) / count)
      const a = angle + dist * step
      mesh.visible = Math.abs(dist) < 2.75
      if (!mesh.visible) continue
      mesh.position.set(3.8 * Math.sin(a), -dist * drop, 3.8 * Math.cos(a))
      mesh.rotation.y = a
      mesh.scale.set(mobile ? 2.15 : 3.14, mobile ? 2 : 2.08, 3.1)
      const focus = 1 - smooth(0.2, 1.98, Math.abs(dist))
      entry.hover += (+(i === s.hover) - entry.hover) * follow(0.08, delta)
      axis.set(1, 0, 0).applyQuaternion(mesh.quaternion)
      const side = clamp(-pos.subVectors(camera.position, mesh.position).normalize().dot(axis), -1, 1)
      const u = mesh.material.uniforms
      u.ratio.value.x = mobile ? 2.15 / 2 : 3.14 / 2.08
      assign(u, { time, mouse, hover: entry.hover, focus, side })
    }
    screen(out)
    renderer.autoClear = false
    renderer.clearDepth()
    renderer.render(cards, camera)
    renderer.autoClear = true
  }
  return {
    render,
    pick,
    resize(w, h, portrait) {
      background.setSize(w, h)
      resolution.set(w, h)
      mobile = portrait
      camera.aspect = w / h
      camera.fov = mobile ? 55 : 35
      camera.updateProjectionMatrix()
    },
    dispose() {
      for (const mesh of meshes) {
        mesh.material.uniforms.letters.value.dispose()
        mesh.material.dispose()
      }
      for (const photo of photos.values()) photo.dispose()
      world.traverse((node) => {
        node.geometry?.dispose()
        node.material?.dispose()
        if (node.isInstancedMesh) node.dispose()
      })
      for (const name of ['tPos', 'tPointColor']) flower.material.uniforms[name].value.dispose()
      geo.dispose()
      screen.dispose()
      background.dispose()
    },
  }
}
