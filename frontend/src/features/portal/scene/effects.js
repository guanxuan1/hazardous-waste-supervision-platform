import * as T from 'three'
import { pass, target, noiseGL, clamp } from './common.js'

// A pair of velocity maps stores the advected pointer field. RG encodes signed velocity, B its lifetime.
export function effects(renderer, normal) {
  let flow = target(160, 96, false),
    next = target(160, 96, false)
  const prev = new T.Vector2(),
    force = new T.Vector2()
  const advect = pass(
    renderer,
    `
    uniform sampler2D field;
    uniform vec2 pointer,force;
    uniform float aspect,dt;
    void main(){
      vec2 v=texture2D(field,st).rg-.50196;
      vec2 p=st-v*dt*.7;
      vec2 unit=vec2(1./160.,1./96.);
      vec3 center=texture2D(field,p).rgb;
      vec3 near=(texture2D(field,p+unit.xy).rgb+texture2D(field,p-unit.xy).rgb+
          texture2D(field,p+vec2(-unit.x,unit.y)).rgb+texture2D(field,p+vec2(unit.x,-unit.y)).rgb)*.25;
      vec3 f=mix(center,near,.19)-vec3(.50196,.50196,0.);
      vec2 d=(st-pointer)*vec2(aspect,1.);
      float w=exp(-dot(d,d)*85.);
      f*=exp(-dt*3.6);
      f.xy+=force*w;
      f.z=max(f.z,min(1.,length(force)*5.)*w);
      gl_FragColor=vec4(f+vec3(.50196,.50196,0.),1.);
    }`,
    { field: null, pointer: new T.Vector2(), force, aspect: 1, dt: 0.016 },
  )
  renderer.setRenderTarget(flow)
  renderer.setClearColor(0x808000, 1)
  renderer.clear()
  renderer.setClearColor(0x000000, 1)
  renderer.setRenderTarget(null)

  const resolution = new T.Vector2(),
    bloom = target(4, 4, false),
    soft = target(4, 4, false)
  const blur = pass(
    renderer,
    `
    uniform sampler2D source;
    uniform vec2 stepUV;
    uniform float threshold;
    void main(){
      vec3 c=vec3(0.);
      for(int i=-5;i<=5;i++){
        float t=float(i);
        vec3 b=texture2D(source,st+stepUV*t).rgb;
        float l=max(b.r,max(b.g,b.b));
        c+=b*mix(1.,smoothstep(.33,.97,l),threshold)*exp(-t*t*.11);
      }
      gl_FragColor=vec4(c*.189,1.);
    }`,
    { source: null, stepUV: new T.Vector2(), threshold: 1 },
  )

  const composite = pass(
    renderer,
    noiseGL +
      `
    uniform sampler2D source,field,normal,lights,before;
    uniform float aspect,transition;
    uniform vec2 resolution,mouse;
    uniform vec3 tint;
    uniform float time,velocity,work;
    void main(){
      vec2 p=st-.5;
      vec3 f=texture2D(field,st).rgb;
      vec2 v=f.xy-.50196;
      vec2 n=texture2D(normal,st*vec2(1.3,.97)).rg-.5;
      float corner=smoothstep(.41,.722,length(p));
      vec2 uv=st-v*.088-n*.022*corner;
      vec2 d=.00036*p+vec2(.0019*velocity,.0008*velocity)+v*.006;
      vec3 c=vec3(texture2D(source,uv+d).r,texture2D(source,uv).g,texture2D(source,uv-d).b);
      vec3 b=texture2D(lights,uv).rgb,flare=vec3(0.);
      for(int i=-4;i<=4;i++){
        float t=float(i);
        flare+=texture2D(lights,uv+vec2(.018,.0004)*t).rgb*exp(-abs(t)*.47);
      }
      c+=b*.235+flare*vec3(.035,.039,.051);
      if(transition>0. && transition<1.){
        float k=transition;
        vec2 detail=st*vec2(aspect,1.);
        vec2 n=texture2D(normal,detail*.85+vec2(.15,-1.5)*k).xy-.5;
        float h=st.y-p.x*.16-(k*1.52-.26);
        float edge=exp(-abs(h)*18.);
        float mask=h+edge*(n.y*.19+n.x*.08);
        float aa=max(.0008,fwidth(mask)*.75);
        float cut=1.-smoothstep(-aa,aa,mask);
        vec2 disturb=n*edge*.24;
        vec3 col=mix(texture2D(before,st+disturb+vec2(0.,-.077*k)).rgb,
          texture2D(source,st-disturb+vec2(0.,.09*(1.-k))).rgb,cut);
        c=col+edge*abs(n.x)*.075;
      }
      vec2 m=mouse*.052;
      float lt=exp(-length((st-vec2(-.08,1.)-m)*vec2(4.,3.)));
      float lb=exp(-length((st-vec2(.07,.0)-m)*vec2(3.6,2.2)));
      float rt=exp(-length((st-vec2(1.02,.04)+m)*vec2(4.3,2.65)));
      vec3 corners=lb*mix(vec3(.13,.20,.27),vec3(.16,.094,.257),work)+rt*vec3(.115,.23,.30)
                    +lt*mix(vec3(.19,.245,.32),vec3(.085,.22,.15),work);
      c+=corners*(.84+.16*sin(time*.32))*mix(pow(smoothstep(.08,.61,length(p)),1.55),.87,work);
      c+=tint*vec3(.01,.03,.04)*corner;
      float grain=hash21(gl_FragCoord.xy+fract(time)*831.);
      c+=(grain-.5)*(.018+corner*.018);
      gl_FragColor=vec4(clamp(c,0.,1.),1.);
    }`,
    {
      source: null,
      field: null,
      before: null,
      aspect: 1,
      transition: 0,
      lights: null,
      normal,
      resolution,
      time: 0,
      mouse: null,
      tint: null,
      velocity: 0,
      work: 1,
    },
  )

  return {
    resize(w, h) {
      resolution.set(w, h)

      for (const rt of [bloom, soft]) rt.setSize(Math.ceil(w * 0.3), Math.ceil(h * 0.3))
    },
    update(state) {
      const point = state.mouse.clone().multiplyScalar(0.5).addScalar(0.5)
      force.copy(point).sub(prev).multiplyScalar(1.7).clampLength(0, 0.24)
      prev.copy(point)
      advect(next, {
        field: flow.texture,
        pointer: point,
        aspect: state.aspect,
        dt: clamp(state.delta, 0.007, 0.07),
      })
      ;[flow, next] = [next, flow]
      return flow.texture
    },
    dispose() {
      for (const resource of [flow, next, bloom, soft, advect, blur, composite]) resource.dispose()
    },
    draw(source, state, before = null) {
      blur(soft, { source, stepUV: new T.Vector2(1.25 / soft.width, 0), threshold: 1 })
      blur(bloom, { source: soft.texture, stepUV: new T.Vector2(0, 1.25 / soft.height), threshold: 0 })
      composite(null, {
        ...state,
        source,
        before,
        transition: state.work,
        field: flow.texture,
        lights: bloom.texture,
      })
    },
  }
}
