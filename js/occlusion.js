// HoloForge — depth-aware hand occlusion
// Each tracked hand becomes an invisible 3D "ghost hand" (capsule per bone, sphere per joint, palm plate)
// placed at its metric position. It writes depth only, so holograms vanish exactly where the real hand
// is IN FRONT of them, and stay visible where the hand reaches behind.
//   Shape mode   : ghost hand at true finger thickness.
//   Precise mode : a thin inner core always occludes; a fatter outer shell occludes only where the
//                  skin-segmentation mask says "skin", so edges follow the real finger silhouette.
import * as THREE from 'three';

const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];
// joint radii in metres for an average adult hand (scaled per hand by palm size)
const R = [0.02, 0.016, 0.012, 0.0105, 0.0095, 0.012, 0.0095, 0.0088, 0.0078, 0.012, 0.0098, 0.009, 0.008, 0.0115, 0.0092, 0.0085, 0.0076, 0.011, 0.0082, 0.0075, 0.0068];
const RING = [0, 1, 2, 5, 9, 13, 17];
const MAXH = 2;

const vert = /* glsl */`
#include <common>
void main(){
  vec4 p = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
  #endif
  gl_Position = projectionMatrix * modelViewMatrix * p;
}`;
const frag = /* glsl */`
uniform sampler2D uMask; uniform float uUseMask, uMirror, uDPR, uThresh; uniform vec2 uScale, uOff, uRes;
void main(){
  if (uUseMask > 0.5) {
    vec2 sp = gl_FragCoord.xy / uDPR;                         // css px, y up
    vec2 uv = vec2((sp.x + uOff.x) / uScale.x, ((uRes.y - sp.y) + uOff.y) / uScale.y);   // video image uv, y down
    if (uMirror > 0.5) uv.x = 1.0 - uv.x;
    if (texture2D(uMask, uv).r < uThresh) discard;
  }
  gl_FragColor = vec4(0.0);
}`;

export class HandOccluder {
  constructor(stage, tracker) {
    this.stage = stage; this.tracker = tracker; this.mode = 'off';
    this.mask = null; this.maskTex = null; this.maskReady = false; this.segmenter = null; this.segBusy = false;
    this.segMs = 0; this.segHz = 0; this._segN = 0; this._segT = 0; this.frameN = 0; this.lastVT = -1;
    this.debug = false;
    const u = stage.bgUniforms;
    const mk = (useMask) => new THREE.ShaderMaterial({
      uniforms: { uMask: { value: null }, uUseMask: { value: useMask ? 1 : 0 }, uMirror: u.uMirror, uScale: u.uScale, uOff: u.uOff, uRes: u.uRes, uDPR: { value: 1 }, uThresh: { value: 0.45 } },
      vertexShader: vert, fragmentShader: frag, colorWrite: false, depthWrite: true, depthTest: true, side: THREE.DoubleSide,
    });
    this.coreMat = mk(false); this.shellMat = mk(true);
    const sph = new THREE.SphereGeometry(1, 12, 8), cyl = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true);
    const make = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.renderOrder = -500; m.count = 0; m.userData.noPick = true; stage.scene.add(m); return m; };
    this.core = { sph: make(sph, this.coreMat, 21 * MAXH), cyl: make(cyl, this.coreMat, BONES.length * MAXH) };
    this.shell = { sph: make(sph, this.shellMat, 21 * MAXH), cyl: make(cyl, this.shellMat, BONES.length * MAXH) };
    // palm plates: one fan per hand (dynamic geometry)
    this.palms = [];
    for (let h = 0; h < MAXH; h++) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((RING.length + 1) * 3), 3));
      const idx = []; for (let i = 0; i < RING.length; i++) idx.push(0, 1 + i, 1 + (i + 1) % RING.length); g.setIndex(idx);
      const m = new THREE.Mesh(g, this.coreMat); m.frustumCulled = false; m.renderOrder = -500; m.visible = false; stage.scene.add(m); this.palms.push(m);
    }
    // debug view: tint the ghost hand so it can be seen
    this.debugMat = new THREE.MeshBasicMaterial({ color: '#ff3df2', transparent: true, opacity: 0.35, depthWrite: false });
  }

  setMode(m) { this.mode = m; if (m === 'precise') this.loadSegmenter(); if (m === 'off') this.hide(); }
  hide() { for (const o of [this.core.sph, this.core.cyl, this.shell.sph, this.shell.cyl]) o.count = 0; this.palms.forEach(p => p.visible = false); }

  // ------------------------------------------------ skin segmentation (MediaPipe multiclass selfie model)
  async loadSegmenter(startAt = 0) {
    if (this.segmenter || this._loading) return; this._loading = true; this.runs = 0; this.segMs = 0;
    try {
      const { FilesetResolver, ImageSegmenter } = await import('../vendor/mediapipe/vision_bundle.mjs');
      const fileset = await FilesetResolver.forVisionTasks(new URL('../vendor/mediapipe/wasm', import.meta.url).href);
      const make = (file, delegate) => ImageSegmenter.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: new URL('../models/' + file, import.meta.url).href, delegate },
        runningMode: 'VIDEO', outputCategoryMask: false, outputConfidenceMasks: true,
      });
      const tries = [['selfie_multiclass_256x256.tflite', 'GPU', 2, 'skin'], ['selfie_multiclass_256x256.tflite', 'CPU', 2, 'skin'], ['selfie_segmenter.tflite', 'GPU', 0, 'person'], ['selfie_segmenter.tflite', 'CPU', 0, 'person']];
      for (const [file, del, cls, kind] of tries.slice(startAt)) {
        try { this.segmenter = await make(file, del); this.maskClass = cls; this.maskKind = kind; this.segDelegate = del; break; } catch (e) { console.warn('segmenter', file, del, e); }
      }
    } catch (e) { console.warn('segmentation unavailable', e); }
    this._loading = false;
  }

  // run segmentation on a small copy of the frame (cheap readback), every 2nd–3rd camera frame
  segment(video, nowMs) {
    if (!this.segmenter || this.segBusy || video.readyState < 2 || video.currentTime === this.lastVT) return;
    this.lastVT = video.currentTime; this.frameN++;
    const every = this.segMs > 9 ? 3 : 2; if (this.frameN % every) return;
    if (!this.tracker.hands.length) return;               // nothing to occlude: save the GPU
    const vw = video.videoWidth, vh = video.videoHeight; if (!vw) return;
    const W = 320, H = Math.round(320 * vh / vw);
    if (!this.cv) { this.cv = document.createElement('canvas'); this.cx = this.cv.getContext('2d', { willReadFrequently: false }); }
    if (this.cv.width !== W || this.cv.height !== H) { this.cv.width = W; this.cv.height = H; }
    this.cx.drawImage(video, 0, 0, W, H);
    const t0 = performance.now(); this.segBusy = true;
    try {
      this.segmenter.segmentForVideo(this.cv, t0, res => {
        const m = res.confidenceMasks?.[this.maskClass]; if (!m) return;
        const f = m.getAsFloat32Array(), w = m.width, h = m.height;
        if (!this.mask || this.mask.length !== w * h) {
          this.mask = new Uint8Array(w * h);
          this.maskTex?.dispose();
          this.maskTex = new THREE.DataTexture(this.mask, w, h, THREE.RedFormat, THREE.UnsignedByteType);
          this.maskTex.magFilter = this.maskTex.minFilter = THREE.LinearFilter; this.shellMat.uniforms.uMask.value = this.maskTex;
        }
        for (let i = 0; i < f.length; i++) this.mask[i] = f[i] * 255;
        this.maskTex.needsUpdate = true; this.maskReady = true;
        res.confidenceMasks.forEach(x => x.close?.());
      });
    } catch (e) { console.warn(e); }
    this.segBusy = false;
    this.segMs += (performance.now() - t0 - this.segMs) * (this.runs < 5 ? 0.5 : 0.1); this._segN++; this.runs++;
    // performance guard: smoothness beats edge quality
    if (this.runs > 15 && this.segMs > 28) this.downgrade();
    if (nowMs - this._segT > 1000) { this.segHz = this._segN * 1000 / (nowMs - this._segT); this._segN = 0; this._segT = nowMs; }
  }

  downgrade() {
    const was = this.maskKind; this.segmenter?.close?.(); this.segmenter = null; this.maskReady = false;
    if (was === 'skin') { this.loadSegmenter(2); this.onNotice?.('Slow GPU: occlusion switched to the fast person model'); }
    else { this.mode = 'shape'; this.onNotice?.('Slow GPU: occlusion switched to shape mode', 'shape'); }
  }

  // ------------------------------------------------ ghost-hand geometry (every render frame)
  update(nowMs, enabled) {
    if (this.mode === 'off' || !enabled) { this.hide(); return; }
    if (this.mode === 'precise') this.segment(this.tracker.video, nowMs);
    const st = this.stage, precise = this.mode === 'precise' && this.maskReady;
    const coreK = precise ? 0.62 : 1.0, shellK = 1.45;
    this.coreMat.uniforms.uDPR.value = this.shellMat.uniforms.uDPR.value = st.renderer.getPixelRatio();
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), D = new THREE.Vector3();
    let ns = 0, nc = 0;
    const hands = this.tracker.hands.slice(0, MAXH);
    hands.forEach((h, hi) => {
      const v = h.view, w = h.wl;
      const palmW = Math.hypot(w[0] - w[27], w[1] - w[28], w[2] - w[29]) || 0.09;     // wrist → middle knuckle
      const scale = THREE.MathUtils.clamp(palmW / 0.09, 0.75, 1.35);
      const zc = (w[2] + w[17] + w[29] + w[41] + w[53]) / 5;                          // palm-centre relative z (m)
      const P = [];
      for (let i = 0; i < 21; i++) {
        const [sx, sy] = st.toScreen(v[i * 3], v[i * 3 + 1]);
        const d = Math.max(0.08, h.viewDepth + (w[i * 3 + 2] - zc));
        P.push(st.toWorld(sx, sy, d));
      }
      const put = (set, k, sphIdx, cylIdx) => {
        for (let i = 0; i < 21; i++) { const r = R[i] * scale * k; M.compose(P[i], Q.identity(), S.setScalar(r)); set.sph.setMatrixAt(sphIdx + i, M); }
        BONES.forEach(([a, b], j) => {
          const r = Math.min(R[a], R[b]) * scale * k; D.subVectors(P[b], P[a]); const len = D.length();
          Q.setFromUnitVectors(Y, D.normalize()); M.compose(P[a].clone().add(P[b]).multiplyScalar(0.5), Q, S.set(r, len, r)); set.cyl.setMatrixAt(cylIdx + j, M);
        });
      };
      put(this.core, coreK, hi * 21, hi * BONES.length);
      if (precise) put(this.shell, shellK, hi * 21, hi * BONES.length);
      ns = (hi + 1) * 21; nc = (hi + 1) * BONES.length;
      // palm plate (fan around the palm centre)
      const pm = this.palms[hi], pos = pm.geometry.attributes.position, c = new THREE.Vector3();
      RING.forEach(i => c.add(P[i])); c.divideScalar(RING.length);
      pos.setXYZ(0, c.x, c.y, c.z); RING.forEach((i, k) => pos.setXYZ(1 + k, P[i].x, P[i].y, P[i].z));
      pos.needsUpdate = true; pm.geometry.computeBoundingSphere(); pm.visible = true;
    });
    for (let hi = hands.length; hi < MAXH; hi++) this.palms[hi].visible = false;
    this.core.sph.count = ns; this.core.cyl.count = nc; this.shell.sph.count = precise ? ns : 0; this.shell.cyl.count = precise ? nc : 0;
    for (const o of [this.core.sph, this.core.cyl, this.shell.sph, this.shell.cyl]) { o.instanceMatrix.needsUpdate = true; o.material = this.debug ? this.debugMat : (o === this.shell.sph || o === this.shell.cyl ? this.shellMat : this.coreMat); }
    this.palms.forEach(p => p.material = this.debug ? this.debugMat : this.coreMat);
  }
}
