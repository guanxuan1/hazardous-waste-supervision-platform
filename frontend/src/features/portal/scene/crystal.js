import * as T from 'three'
import { uniforms, noiseGL, rng } from './common.js'

// Shared dichroic surface for the glass emblem, links and vertebrae.
export function crystal(geometry, assets, kind = 0, instances = 0) {
  const shader = new T.ShaderMaterial({
    uniforms: uniforms({ env: assets.env, matcap: assets.matcap, time: 0, kind, light: 1 }),
    vertexShader: `
      varying vec3 N,V,P;
      void main(){
        vec4 pos=vec4(position,1.);
        vec3 n=normal;
        #ifdef USE_INSTANCING
          pos=instanceMatrix*pos;
          n=mat3(instanceMatrix)*n;
        #endif
        P=pos.xyz;
        pos=modelViewMatrix*pos;
        N=normalize(normalMatrix*n);
        V=-pos.xyz;
        gl_Position=projectionMatrix*pos;
      }`,
    fragmentShader:
      noiseGL +
      `
      varying vec3 N,V,P;
      uniform sampler2D matcap,env;
      uniform float time,kind,light;
      void main(){
        vec3 n=normalize(N),v=normalize(V);
        vec3 r=reflect(-v,n);
        vec2 m=r.xy/(2.*sqrt(max(.001,dot(r.xy,r.xy)+(r.z+1.)*(r.z+1.))))+.5;
        float fres=pow(1.-abs(dot(n,v)),2.1);
        vec3 tex=texture2D(matcap,m).rgb;
        vec3 ref=texture2D(env,vec2(.5+atan(r.z,r.x)/6.283,.5+asin(r.y)/3.142)).rgb;
        float dist=noise(P.xy*4.+r.xz*4.+time*.079);
        float strip=pow(.5+.5*sin(r.y*9.+2.8*dist+1.3*r.z),4.);
        float spot=pow(max(dot(r,normalize(vec3(-.13,.82,.68))),0.),28.);
        vec3 c;
        if(kind<.5){
          vec3 iridescent=mix(vec3(.12,.65,.95),vec3(1.,.32,.64),smoothstep(.18,.78,dist));
          c=(iridescent*.82+tex*.31)*(.046+.37*strip+.58*tex.r+.25*ref.r)*(.47+.65*dist);
          c+=vec3(.18,.32,.46)*fres+spot*vec3(.8,1.,1.3);
          c*=.62+.45*hash21(gl_FragCoord.xy*.3);
        }else if(kind<1.5){
          float t=atan(P.y,P.x);
          float caustic=pow(max(0.,cos(t+.48*time-1.8)),14.);
          vec3 prism=spectrum(t*.65-.17*time+dist*.14);
          c=mix(vec3(.04,.065,.079),vec3(.38,.54,.67),tex.r*.85+ref.r*.32);
          c+=vec3(.83,.91,.93)*(.8*strip+.8*fres+spot);
          c*=.26+.8*max(abs(n.y),abs(n.x));
          c+=prism*caustic*(.4+strip+ref.r*.75);
          c+=pow(1.-abs(dot(v,n)),4.)*vec3(.64,.72,.72);
          // Project the ice-indigo gradient along the SVG axis, keeping glass reflections at the edges.
          float tLogo=clamp(.52+dot(P.xy,vec2(.218,-.538)),0.,1.);
          vec3 ice=mix(vec3(.957,.984,1.),vec3(.682,.91,1.),min(tLogo/.38,1.));
          ice=mix(ice,vec3(.384,.624,.976),clamp((tLogo-.38)/.33,0.,1.));
          ice=mix(ice,vec3(.451,.459,.937),max(0.,(tLogo-.71)/.29));
          c+=ice*pow(abs(n.z),5.)*(.77+.07*sin(P.y*5.+time));
        }else{
          c=(vec3(.17,.38,.53)+vec3(.35,.12,.36)*dist)*(.24+tex.r+.85*strip)+.4*fres+spot;
        }
        gl_FragColor=vec4(c*light,1.);
      }`,
  })
  return instances ? new T.InstancedMesh(geometry, shader, instances) : new T.Mesh(geometry, shader)
}

function dataMap(values, stride) {
  const array = new Float32Array(256 * 256 * 4),
    rand = rng(895)
  for (let i = 0; i < 65536; i++) {
    array[4 * i] = values[stride * i]
    array[4 * i + 1] = values[stride * i + 1]
    array[4 * i + 2] = values[stride * i + 2]
    array[4 * i + 3] = rand()
  }
  const map = new T.DataTexture(array, 256, 256, T.RGBAFormat, T.FloatType)
  map.needsUpdate = true
  return map
}

export function particles(assets, compact) {
  const flower = assets.flower
  const cols = dataMap(flower.attributes.randoms.array, 3)
  const pos = dataMap(flower.attributes.position.array, 3)
  const g = new T.BufferGeometry()
  g.setAttribute('position', flower.attributes.position)
  if (compact) g.setDrawRange(0, 16384)
  const material = new T.ShaderMaterial({
    uniforms: uniforms({
      tPos: pos,
      tPointColor: cols,
      uScroll: 0,
      uRotate: 0,
      time: 0,
      pixels: 640,
      orb: assets.orb,
    }),
    blending: T.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    vertexShader:
      noiseGL +
      `
      uniform sampler2D tPos,tPointColor;
      uniform float uScroll,time,uRotate,pixels;
      varying vec4 color;
      varying float spin;
      void main(){
        vec2 uv=(vec2(float(gl_VertexID%256),float(gl_VertexID/256))+.5)/256.;
        vec4 point=texture2D(tPos,uv);
        vec4 pigment=texture2D(tPointColor,uv);
        float seed=point.w;
        vec3 p=point.xyz*vec3(.42,.39,.49);
        float outer=step(.984,seed);
        float k=sin(uScroll*3.14159);
        float angle=uScroll*12.566+uRotate+time*.064+sin(p.y*.55+time*.17)*.1;
        angle+=smoothstep(2.,8.,abs(p.y))*(.61+uScroll)*sign(p.y);
        float drift=.48*simplex(vec2(p.y*.47+time*.22,p.x*.84))+seed-.5;
        p.xz=mat2(cos(angle),-sin(angle),sin(angle),cos(angle))*p.xz;
        p.xz*=1.19-.2*k+outer*1.32;
        p+=vec3(drift,sin(time*.42+seed*6.28),cos(time*.4+pigment.g))*vec3(.21,.10,.15);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        float shine=pow(.5+.5*cos(seed*470.+time*3.1),25.);
        gl_PointSize=clamp((.9+pow(seed,4.)*4.+shine*1.3)*pixels/640.*11./max(1.,-mv.z),1.,11.);
        vec3 tone=mix(pigment.rgb,vec3(.37,.25,.87),.12);
        color=vec4(tone*(.82+shine*1.3),(.24+.48*seed)*(1.-smoothstep(9.,17.,-mv.z)));
        spin=time*.4+seed*6.28;
      }`,
    fragmentShader: `
      varying vec4 color;
      varying float spin;
      uniform sampler2D orb;
      void main(){
        vec2 q=gl_PointCoord-.5;
        if(dot(q,q)>.246)discard;
        vec2 uv=mat2(cos(spin),sin(spin),-sin(spin),cos(spin))*q+.5;
        vec3 m=texture2D(orb,uv).rgb;
        vec3 t=color.rgb*(.45+m*1.4)+pow(m,vec3(6.))*.3;
        gl_FragColor=vec4(t,color.a*(1.-smoothstep(.12,.25,dot(q,q))));
      }`,
  })
  const points = new T.Points(g, material)
  points.frustumCulled = false
  return points
}

export function sculpture(assets) {
  const group = new T.Group(),
    spine = crystal(assets.spine, assets, 0, 39),
    chain = crystal(assets.chain, assets, 2, 100)
  const temp = new T.Object3D()
  for (let i = 0; i < 39; i++) {
    temp.position.set(0, 11 - 0.65 * i, 0)
    temp.rotation.set(0.07 * Math.sin(i), i * 0.4, 0)
    temp.scale.setScalar(3.12)
    temp.updateMatrix()
    spine.setMatrixAt(i, temp.matrix)
  }
  for (let i = 0; i < 100; i++) {
    const a = 0.102 * i
    temp.position.set(1.04 * Math.cos(a), 10 - i * 0.21, 1.04 * Math.sin(a))
    temp.rotation.set(0.42 * Math.cos(a), ((i % 2) * Math.PI) / 2, -0.42 * Math.sin(a))
    temp.scale.setScalar(1.8)
    temp.updateMatrix()
    chain.setMatrixAt(i, temp.matrix)
  }
  group.add(spine, chain)
  return {
    group,
    update(s, y) {
      const step = Math.floor(-y / 0.65)
      group.position.y = -step * 0.65
      group.rotation.y = step * 0.4 + Math.sin(s.time * 0.21) * 0.14
      chain.rotation.y = -step * 0.4 - (0.102 * y) / 0.21 + s.time * 0.033
      spine.material.uniforms.time.value = chain.material.uniforms.time.value = s.time
    },
  }
}
