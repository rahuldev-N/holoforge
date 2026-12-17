// HoloForge — materials: hologram shader, solid PBR, glow, edge lines
import * as THREE from 'three';

export const SHARED = { uTime: { value: 0 }, clip: [] };
export const HOLO_CYAN = new THREE.Color('#5ef2ff');
const HOT = new THREE.Color('#ff9b3d');

const holoVert = /* glsl */`
#include <common>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <clipping_planes_pars_vertex>
varying vec3 vN; varying vec3 vV; varying vec3 vW; varying vec3 vL;
void main(){
  #include <beginnormal_vertex>
  #include <morphinstance_vertex>
  #include <morphnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <skinning_vertex>
  vec4 p = vec4(transformed,1.0); vec3 n = objectNormal;
  #ifdef USE_INSTANCING
    p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
  #endif
  vL = p.xyz;
  vec4 wp = modelMatrix * p; vW = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  vN = normalize(mat3(viewMatrix) * mat3(modelMatrix) * n);
  vV = -mvPosition.xyz;
  gl_Position = projectionMatrix * mvPosition;
  #include <clipping_planes_vertex>
}`;
const holoFrag = /* glsl */`
#include <common>
#include <clipping_planes_pars_fragment>
uniform vec3 uColor; uniform float uTime, uHi, uOpacity, uGain, uSeed;
varying vec3 vN; varying vec3 vV; varying vec3 vW; varying vec3 vL;
void main(){
  #include <clipping_planes_fragment>
  vec3 n = normalize(vN); vec3 v = normalize(vV);
  float fres = pow(1.0 - abs(dot(n, v)), 2.2);
  float scan = smoothstep(0.35, 1.0, sin(vW.y * 820.0 - uTime * 7.0)) * 0.10;
  float sweep = smoothstep(0.985, 1.0, sin(vW.y * 18.0 - uTime * 2.2 + uSeed)) * 0.55;
  float flick = 0.93 + 0.07 * sin(uTime * 37.0 + uSeed * 9.0) * sin(uTime * 11.0);
  vec3 hi = vec3(1.0, 0.61, 0.24);
  vec3 base = mix(uColor, hi, clamp(uHi, 0.0, 1.0) * 0.85);
  float body = 0.05 + fres * 0.8 + scan + sweep;
  vec3 col = base * body * uGain * flick * (1.0 + uHi * 0.9);
  float a = clamp((0.06 + fres * 0.8 + scan + sweep * 0.6) * uOpacity, 0.0, 1.0);
  gl_FragColor = vec4(col * uOpacity, a); 
#include <colorspace_fragment>

}`;

export function holoMaterial(color, { gain = 1, seed = Math.random() * 6.28 } = {}) {
  const tint = new THREE.Color(color).lerp(HOLO_CYAN, 0.55);
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: tint }, uTime: SHARED.uTime, uHi: { value: 0 }, uOpacity: { value: 1 }, uGain: { value: gain }, uSeed: { value: seed } },
    vertexShader: holoVert, fragmentShader: holoFrag,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide,
    clipping: true, clippingPlanes: SHARED.clip,
  });
}

export function solidMaterial(spec) {
  if (spec.orig) {
    const m = spec.orig.clone(); m.clippingPlanes = SHARED.clip;
    m.userData.baseEmissive = m.emissive ? m.emissive.clone() : null; m.userData.baseOpacity = m.opacity; m.userData.baseTransparent = m.transparent;
    return m;
  }
  const m = new THREE.MeshStandardMaterial({
    color: spec.color, metalness: spec.metal ?? 0.3, roughness: spec.rough ?? 0.5,
    emissive: spec.emissive ? new THREE.Color(spec.emissive) : new THREE.Color(0), emissiveIntensity: spec.ei ?? 1,
    transparent: !!spec.opacity && spec.opacity < 1, opacity: spec.opacity ?? 1,
    side: spec.double ? THREE.DoubleSide : THREE.FrontSide, clippingPlanes: SHARED.clip, flatShading: !!spec.flat,
    depthWrite: !(spec.opacity && spec.opacity < 0.6),
  });
  m.userData.baseEmissive = m.emissive.clone(); m.userData.baseOpacity = m.opacity; m.userData.baseTransparent = m.transparent;
  return m;
}

// Additive self-lit material that blooms in both render modes (flames, plasma, LEDs)
export function glowMaterial(color, intensity = 2, opts = {}) {
  const m = new THREE.MeshBasicMaterial({
    color: new THREE.Color(color).multiplyScalar(intensity), transparent: true, opacity: opts.opacity ?? 1,
    blending: THREE.AdditiveBlending, depthWrite: false, side: opts.double ? THREE.DoubleSide : THREE.FrontSide,
    clippingPlanes: opts.noClip ? null : SHARED.clip,
  });
  m.userData.glow = true; m.userData.base = new THREE.Color(color); m.userData.intensity = intensity;
  m.setGlow = (i, c) => { m.userData.intensity = i; m.color.copy(c ? new THREE.Color(c) : m.userData.base).multiplyScalar(i); };
  return m;
}

export function edgeMaterial() {
  return new THREE.LineBasicMaterial({ color: HOLO_CYAN.clone().multiplyScalar(0.9), transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, clippingPlanes: SHARED.clip });
}

// Animated shader for exhaust plumes / energy cones (Mach diamonds + turbulence)
export function plumeMaterial(core = '#ffd9a0', edge = '#ff6a2a', opts = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: SHARED.uTime, uPower: { value: 0 }, uCore: { value: new THREE.Color(core) }, uEdge: { value: new THREE.Color(edge) }, uDiamonds: { value: opts.diamonds ?? 1 } },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){ vUv=uv; vec4 mv=modelViewMatrix*vec4(position,1.0); vN=normalize(normalMatrix*normal); vV=-mv.xyz; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform float uTime,uPower,uDiamonds; uniform vec3 uCore,uEdge; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      float h(float n){return fract(sin(n)*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);float a=h(i.x+i.y*57.),b=h(i.x+1.+i.y*57.),c=h(i.x+(i.y+1.)*57.),d=h(i.x+1.+(i.y+1.)*57.);return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);}
      void main(){
        float y = 1.0 - vUv.y;                       // 0 at nozzle exit → 1 at tip
        float facing = abs(dot(normalize(vN), normalize(vV)));
        float n = noise(vec2(vUv.x*12.0, y*10.0 - uTime*14.0)) * 0.6 + noise(vec2(vUv.x*30.0, y*25.0 - uTime*30.0)) * 0.4;
        float fade = pow(1.0 - y, 1.6);
        float diamonds = uDiamonds * pow(0.5 + 0.5*cos(y * 34.0), 6.0) * (1.0 - y) * 0.9;
        float core = pow(facing, 2.0);
        vec3 col = mix(uEdge, uCore, core) * (fade * (0.55 + n*0.7) + diamonds) * uPower * 2.4;
        gl_FragColor = vec4(col, 1.0); 
#include <colorspace_fragment>

      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
}

// Round additive points (airflow, data packets, blood)
export function pointsMaterial(size = 6) {
  return new THREE.ShaderMaterial({
    uniforms: { uSize: { value: size }, uScale: { value: 1 } },
    vertexShader: `attribute vec3 color; attribute float alpha; varying vec3 vC; varying float vA; uniform float uSize,uScale;
      void main(){ vC=color; vA=alpha; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=uSize*uScale/max(0.05,-mv.z); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec3 vC; varying float vA; void main(){ float d=length(gl_PointCoord-0.5); float a=smoothstep(0.5,0.0,d); gl_FragColor=vec4(vC*a*vA*1.6, 1.0); 
#include <colorspace_fragment>
 }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}
export { HOT };
