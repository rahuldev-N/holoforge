// HoloForge — renderer, AR camera, video backdrop, bloom, projector base
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SHARED, glowMaterial, HOLO_CYAN } from './materials.js';
import { TUNE } from './tracker.js';

export class Stage {
  constructor(el, video) {
    this.el = el; this.video = video; this.mirror = true; this.hasVideo = false; this.bloomOn = true;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', alpha: false });
    r.setPixelRatio(Math.min(devicePixelRatio, 1.75)); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.NoToneMapping;
    r.localClippingEnabled = true; el.appendChild(r.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.01, 30);
    // environment for solid mode
    const pm = new THREE.PMREMGenerator(r); this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.add(new THREE.HemisphereLight('#cfefff', '#1a2228', 0.6));
    const key = new THREE.DirectionalLight('#ffffff', 1.6); key.position.set(0.6, 1, 0.8); this.scene.add(key);

    // backdrop: camera feed (cover-fit, mirrored) or a dark lab grid
    this.bgUniforms = { uTex: { value: null }, uHas: { value: 0 }, uScale: { value: new THREE.Vector2(1, 1) }, uOff: { value: new THREE.Vector2() }, uMirror: { value: 1 }, uTime: SHARED.uTime, uRes: { value: new THREE.Vector2(1, 1) }, uFocus: { value: new THREE.Vector3(0, 0, 0) }, uDim: { value: 0.55 } };
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: this.bgUniforms, depthTest: false, depthWrite: false,
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,1.0,1.0); }`,
      fragmentShader: `uniform sampler2D uTex; uniform float uHas,uMirror,uTime,uDim; uniform vec2 uScale,uOff,uRes; uniform vec3 uFocus; varying vec2 vUv;
        void main(){
          vec2 sp = vUv * uRes; // screen px, y up
          vec3 col;
          if(uHas > 0.5){
            vec2 uv = vec2((sp.x + uOff.x) / uScale.x, 1.0 - ((uRes.y - sp.y) + uOff.y) / uScale.y);
            if(uMirror > 0.5) uv.x = 1.0 - uv.x;
            col = texture2D(uTex, uv).rgb;
            col = col * 0.72 + vec3(0.0, 0.012, 0.02);           // dim + cool grade so holograms pop
            // AR contrast dimming: the room darkens softly behind the hologram
            float fd = length(sp - vec2(uFocus.x, uRes.y - uFocus.y));
            col *= 1.0 - uDim * smoothstep(uFocus.z * 1.6, uFocus.z * 0.35, fd);
          } else {
            vec2 g = abs(fract(sp / 48.0) - 0.5);
            float line = smoothstep(0.485, 0.5, max(g.x, g.y));
            float vig = 1.0 - length(vUv - vec2(0.5, 0.45)) * 0.9;
            col = vec3(0.004, 0.02, 0.028) * (0.6 + vig) + vec3(0.02, 0.09, 0.11) * line * vig;
          }
          gl_FragColor = vec4(col, 1.0); 
#include <colorspace_fragment>

        }`,
    }));
    bg.frustumCulled = false; bg.renderOrder = -1000; this.scene.add(bg);

    // hologram rig:  anchor (position, scale) → pivot (rotation) → model
    this.anchor = new THREE.Group(); this.pivot = new THREE.Group(); this.anchor.add(this.pivot); this.scene.add(this.anchor);
    this.base = this.makeBase(); this.anchor.add(this.base);

    // post
    this.composer = new EffectComposer(r);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.7, 0.4, 0.86);
    this.composer.addPass(this.bloom); this.composer.addPass(new OutputPass());
    this.resize(); addEventListener('resize', () => this.resize());
  }

  makeBase() {
    const g = new THREE.Group(); g.position.y = -1.18;
    const ring = (R, t, c, i) => new THREE.Mesh(new THREE.TorusGeometry(R, t, 8, 96), glowMaterial(c, i, { noClip: true }));
    const r1 = ring(1.05, 0.008, '#5ef2ff', 1.6); r1.rotation.x = Math.PI / 2; g.add(r1);
    const r2 = ring(0.92, 0.004, '#5ef2ff', 1.0); r2.rotation.x = Math.PI / 2; g.add(r2);
    const ticks = new THREE.Group();
    for (let i = 0; i < 48; i++) { const t = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.004, i % 4 ? 0.05 : 0.1), glowMaterial('#5ef2ff', 1.2, { noClip: true })); const a = i / 48 * Math.PI * 2; t.position.set(Math.cos(a) * 1.15, 0, Math.sin(a) * 1.15); t.rotation.y = -a; ticks.add(t); }
    g.add(ticks); this.baseTicks = ticks;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.05, 64), new THREE.ShaderMaterial({
      uniforms: { uTime: SHARED.uTime }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `uniform float uTime; varying vec2 vUv; void main(){ float r=length(vUv-0.5)*2.0; float rings=smoothstep(0.92,1.0,sin(r*40.0-uTime*3.0))*0.25; float a=(1.0-r)*0.18+rings*(1.0-r); gl_FragColor=vec4(vec3(0.37,0.95,1.0)*a,1.0); 
#include <colorspace_fragment>
} `,
    }));
    disc.rotation.x = -Math.PI / 2; g.add(disc);
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.05, 2.4, 64, 1, true), new THREE.ShaderMaterial({
      uniforms: { uTime: SHARED.uTime }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `uniform float uTime; varying vec2 vUv; void main(){ float a=pow(1.0-vUv.y,3.0)*0.10*(0.8+0.2*sin(vUv.x*80.0+uTime*2.0)); gl_FragColor=vec4(vec3(0.37,0.95,1.0)*a,1.0); 
#include <colorspace_fragment>
} `,
    }));
    cone.position.y = 1.2; g.add(cone);
    g.traverse(o => { o.userData.noPick = true; });
    return g;
  }

  setVideo(on) {
    this.hasVideo = on;
    if (on) { const t = new THREE.VideoTexture(this.video); t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearFilter; this.bgUniforms.uTex.value = t; }
    this.bgUniforms.uHas.value = on ? 1 : 0; this.resize();
  }
  // adaptive quality: render resolution cap (the governor in main.js picks it from the measured frame rate)
  setPixelCap(cap) { const pr = Math.min(devicePixelRatio, cap); if (Math.abs(pr - this.renderer.getPixelRatio()) < 0.01) return; this.renderer.setPixelRatio(pr); this.composer.setPixelRatio?.(pr); this.resize(); }
  setMirror(m) { this.mirror = m; this.bgUniforms.uMirror.value = m ? 1 : 0; }

  resize() {
    const W = innerWidth, H = innerHeight; this.W = W; this.H = H;
    this.renderer.setSize(W, H); this.composer.setSize(W, H);
    const pr = this.renderer.getPixelRatio(); this.bloom.resolution.set(W * pr / 2, H * pr / 2);
    const vw = this.video.videoWidth || 1280, vh = this.video.videoHeight || 720;
    const k = this.hasVideo ? Math.max(W / vw, H / vh) : 1;
    this.cover = { k, DW: vw * k, DH: vh * k, ox: (vw * k - W) / 2, oy: (vh * k - H) / 2, vw, vh };
    this.bgUniforms.uScale.value.set(this.cover.DW, this.cover.DH); this.bgUniforms.uOff.value.set(this.cover.ox, this.cover.oy); this.bgUniforms.uRes.value.set(W, H);
    // match the virtual camera to the physical webcam so hand depth is metric-consistent
    let fovV;
    if (this.hasVideo) { const fVideo = (vw / 2) / Math.tan(THREE.MathUtils.degToRad(TUNE.hfov) / 2); fovV = 2 * Math.atan((H / 2) / (k * fVideo)); }
    else fovV = THREE.MathUtils.degToRad(W / H < 0.8 ? 62 : 46);
    this.camera.fov = THREE.MathUtils.radToDeg(fovV); this.camera.aspect = W / H; this.camera.updateProjectionMatrix();
    this.tanV = Math.tan(fovV / 2); this.tanH = this.tanV * W / H;
  }

  // normalized video landmark → screen px
  toScreen(x, y) { const c = this.cover; const u = this.mirror ? 1 - x : x; return [u * c.DW - c.ox, y * c.DH - c.oy]; }
  // screen px + metric depth → world point (camera sits at origin looking down −Z)
  toWorld(sx, sy, d, out = new THREE.Vector3()) {
    const nx = sx / this.W * 2 - 1, ny = -(sy / this.H * 2 - 1);
    return out.set(nx * this.tanH * d, ny * this.tanV * d, -d);
  }
  toScreenFromWorld(v) { const p = v.clone().project(this.camera); return [(p.x + 1) / 2 * this.W, (1 - p.y) / 2 * this.H, p.z]; }

  render() { if (this.bloomOn) this.composer.render(); else this.renderer.render(this.scene, this.camera); }
}
