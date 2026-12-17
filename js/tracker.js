// HoloForge — hand tracking engine
// MediaPipe HandLandmarker (GPU) → One-Euro filtering → metric depth → gesture features.
// Detection runs at camera rate; the render loop calls sample() at display rate, which
// interpolates with a short critically-damped follow so motion stays fluid at 60–120 Hz.
import * as THREE from 'three';

// ---------------------------------------------------------------- One-Euro filter
const alpha = (dt, cutoff) => { const tau = 1 / (2 * Math.PI * cutoff); return 1 / (1 + tau / dt); };
export class OneEuro {
  constructor(minCutoff = 1, beta = 0, dCutoff = 1) { Object.assign(this, { minCutoff, beta, dCutoff }); this.x = null; }
  reset() { this.x = null; }
  filter(x, t) {
    if (this.x === null) { this.x = x; this.dx = 0; this.t = t; return x; }
    const dt = Math.max(1e-3, t - this.t); this.t = t;
    const d = (x - this.x) / dt;
    this.dx += alpha(dt, this.dCutoff) * (d - this.dx);
    const c = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += alpha(dt, c) * (x - this.x);
    return this.x;
  }
}
// Vector One-Euro: one shared speed estimate per point keeps x/y/z coherent.
class PointFilter {
  constructor(n, minCutoff, beta, dCutoff = 1) { this.n = n; this.mc = minCutoff; this.beta = beta; this.dc = dCutoff; this.x = null; }
  filter(arr, t) { // arr: Float32Array(n*3)
    if (!this.x) { this.x = arr.slice(); this.dx = new Float32Array(this.n); this.t = t; return this.x; }
    const dt = Math.max(1e-3, t - this.t); this.t = t;
    const ad = alpha(dt, this.dc);
    for (let i = 0; i < this.n; i++) {
      const k = i * 3, ex = arr[k] - this.x[k], ey = arr[k + 1] - this.x[k + 1], ez = arr[k + 2] - this.x[k + 2];
      const speed = Math.hypot(ex, ey, ez * 0.5) / dt;
      this.dx[i] += ad * (speed - this.dx[i]);
      const a = alpha(dt, this.mc + this.beta * this.dx[i]);
      this.x[k] += a * ex; this.x[k + 1] += a * ey; this.x[k + 2] += a * ez;
    }
    return this.x;
  }
}

// ---------------------------------------------------------------- tuning
export const TUNE = {
  pinchOn: 0.30, pinchOff: 0.46,      // thumb-tip ↔ finger-tip distance / palm length (metric world landmarks)
  curlIn: 1.22, curlOut: 1.58,        // fingertip-to-wrist / knuckle-to-wrist
  lostGraceMs: 260,                    // keep a hand (and its grab) alive through brief dropouts
  follow: 0.016,                       // render-rate follow time-constant (s)
  lead: 0.012, predictMax: 0.05,       // motion prediction between camera frames (s)
  hfov: 64,                            // assumed webcam horizontal FOV (deg)
};

const TIP = [4, 8, 12, 16, 20], MCP = [2, 5, 9, 13, 17];
let HID = 1;

export class Hand {
  constructor() {
    this.id = HID++;
    this.lmF = new PointFilter(21, 1.6, 22, 1.0);     // normalized image coords (speed units ≈ screens/s)
    this.wlF = new PointFilter(21, 1.2, 9, 1.0);      // metric world landmarks
    this.depthF = new OneEuro(0.7, 1.4, 1.0);
    this.lm = new Float32Array(63); this.wl = new Float32Array(63); this.prevLm = new Float32Array(63); this.detT = 0; this.detDt = 1 / 30; this.pred = new Float32Array(63);
    this.view = new Float32Array(63);                 // render-rate smoothed normalized landmarks
    this.depth = 0.45; this.viewDepth = 0.45;
    this.q = new THREE.Quaternion(); this.viewQ = new THREE.Quaternion();
    this.pinch = false; this.mid = false; this.pinchP = 0; this.midP = 0;
    this.pinchRatio = 1; this.midRatio = 1; this.curls = [2, 2, 2, 2];
    this.pose = 'none'; this.poseCand = 'none'; this.poseN = 0; this.poseSince = 0;
    this.onN = 0; this.offN = 0; this.mOnN = 0; this.mOffN = 0;
    this.lastSeen = 0; this.firstSample = true; this.label = '';
  }
  wrist() { return [this.lm[0], this.lm[1]]; }
}

const v3 = (a, i) => [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]];
const dist3 = (a, i, j) => Math.hypot(a[i * 3] - a[j * 3], a[i * 3 + 1] - a[j * 3 + 1], a[i * 3 + 2] - a[j * 3 + 2]);

export class HandTracker {
  constructor(video) {
    this.video = video; this.hands = []; this.ready = false; this.lastVT = -1;
    this.latency = 0; this.detectFps = 0; this._fpsN = 0; this._fpsT = 0; this.mirror = true;
    this.synthetic = null; // test hook: array of fake results
  }

  async init(onProgress = () => {}) {
    onProgress('Loading hand-tracking runtime…', 0.15);
    const { FilesetResolver, HandLandmarker } = await import('../vendor/mediapipe/vision_bundle.mjs');
    const fileset = await FilesetResolver.forVisionTasks(new URL('../vendor/mediapipe/wasm', import.meta.url).href);
    onProgress('Loading hand model (7.8 MB)…', 0.45);
    const make = (delegate) => HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: new URL('../models/hand_landmarker.task', import.meta.url).href, delegate },
      runningMode: 'VIDEO', numHands: 2,
      minHandDetectionConfidence: 0.55, minHandPresenceConfidence: 0.55, minTrackingConfidence: 0.5,
    });
    try { this.lmk = await make('GPU'); this.delegate = 'GPU'; }
    catch (e) { console.warn('GPU delegate failed, using CPU', e); this.lmk = await make('CPU'); this.delegate = 'CPU'; }
    onProgress('Hand model ready', 0.9);
    this.ready = true;
  }

  // Called every render frame. Runs detection only when the camera produced a new frame.
  update(nowMs) {
    let res = null;
    if (this.synthetic) { res = this.synthetic(nowMs); }
    else if (this.ready && this.video.readyState >= 2 && this.video.currentTime !== this.lastVT) {
      this.lastVT = this.video.currentTime;
      const t0 = performance.now();
      try { res = this.lmk.detectForVideo(this.video, t0); } catch (e) { console.warn(e); }
      this.latency += (performance.now() - t0 - this.latency) * 0.1;
      this._fpsN++;
    }
    if (nowMs - this._fpsT > 1000) { this.detectFps = this._fpsN * 1000 / (nowMs - this._fpsT); this._fpsN = 0; this._fpsT = nowMs; }
    if (res) this.ingest(res, nowMs);
    // retire hands that are gone
    this.hands = this.hands.filter(h => nowMs - h.lastSeen < TUNE.lostGraceMs);
  }

  ingest(res, nowMs) {
    const t = nowMs / 1000;
    const L = res.landmarks || [], W = res.worldLandmarks || [], H = res.handedness || res.handednesses || [];
    const used = new Set();
    for (let k = 0; k < L.length; k++) {
      const lm = L[k], wl = W[k]; if (!lm || !wl) continue;
      // match to an existing hand by wrist proximity → stable identities (and grabs) across frames
      let best = null, bd = 0.22;
      for (const h of this.hands) { if (used.has(h)) continue; const d = Math.hypot(h.lm[0] - lm[0].x, h.lm[1] - lm[0].y); if (d < bd) { bd = d; best = h; } }
      if (!best) { best = new Hand(); this.hands.push(best); }
      used.add(best);
      const rawL = new Float32Array(63), rawW = new Float32Array(63);
      for (let i = 0; i < 21; i++) { rawL[i * 3] = lm[i].x; rawL[i * 3 + 1] = lm[i].y; rawL[i * 3 + 2] = lm[i].z; rawW[i * 3] = wl[i].x; rawW[i * 3 + 1] = wl[i].y; rawW[i * 3 + 2] = wl[i].z; }
      if (best.detT) { const dtd = Math.max(0.008, t - best.detT); best.prevLm.set(best.lm); best.detDt = dtd; }
      best.lm.set(best.lmF.filter(rawL, t)); best.wl.set(best.wlF.filter(rawW, t)); best.detT = t;
      if (!best.prevLm.some(v => v)) best.prevLm.set(best.lm);
      best.label = H[k]?.[0]?.categoryName || '';
      best.lastSeen = nowMs;
      this.features(best, nowMs);
    }
  }

  // ---------------------------------------------------------------- gesture features
  features(h, nowMs) {
    const w = h.wl;
    const palm = Math.max(1e-4, dist3(w, 0, 9));
    h.pinchRatio = dist3(w, 4, 8) / palm;
    h.midRatio = dist3(w, 4, 12) / palm;
    for (let f = 1; f < 5; f++) h.curls[f - 1] = dist3(w, TIP[f], 0) / Math.max(1e-4, dist3(w, MCP[f], 0));
    const [ci, cm, cr, cp] = h.curls;
    const curled = c => c < TUNE.curlIn, ext = c => c > TUNE.curlOut;

    // pose with 3-frame debounce
    let pose = 'none';
    if (curled(ci) && curled(cm) && curled(cr) && curled(cp) && h.pinchRatio > 0.18) pose = 'fist';
    else if (ext(ci) && ext(cm) && ext(cr) && ext(cp) && h.pinchRatio > 0.7) pose = 'open';
    else if (ext(ci) && ext(cm) && curled(cr) && curled(cp) && h.pinchRatio > 0.55) pose = 'peace';
    if (pose === h.poseCand) h.poseN++; else { h.poseCand = pose; h.poseN = 1; }
    if (h.poseN >= 3 && h.pose !== pose) { h.pose = pose; h.poseSince = nowMs; }

    // index pinch with hysteresis + debounce; a fist never starts a pinch
    const { pinchOn, pinchOff } = TUNE;
    h.pinchP = Math.min(1, Math.max(0, (0.95 - h.pinchRatio) / (0.95 - pinchOn)));
    h.midP = Math.min(1, Math.max(0, (0.95 - h.midRatio) / (0.95 - pinchOn)));
    if (!h.pinch) {
      const want = h.pinchRatio < pinchOn && pose !== 'fist' && h.pose !== 'fist' && !h.mid && h.pinchRatio <= h.midRatio;
      h.onN = want ? h.onN + 1 : 0;
      if (h.onN >= 2 || (want && h.pinchRatio < pinchOn * 0.6)) { h.pinch = true; h.offN = 0; }
    } else {
      h.offN = h.pinchRatio > pinchOff ? h.offN + 1 : 0;
      if (h.offN >= 2) { h.pinch = false; h.onN = 0; }
    }
    // thumb–middle pinch (inspect) — only when index is clearly not the one pinching
    if (!h.mid) {
      const want = !h.pinch && h.midRatio < pinchOn && h.pinchRatio > pinchOn * 1.35 && pose !== 'fist' && h.pose !== 'fist';
      h.mOnN = want ? h.mOnN + 1 : 0;
      if (h.mOnN >= 2) { h.mid = true; h.mOffN = 0; }
    } else {
      h.mOffN = h.midRatio > pinchOff ? h.mOffN + 1 : 0;
      if (h.mOffN >= 2) { h.mid = false; h.mOnN = 0; }
    }

    // metric depth from least-foreshortened palm segment:  d = f · L_world / L_image
    const vw = this.video.videoWidth || 1280, vh = this.video.videoHeight || 720;
    const f = (vw / 2) / Math.tan(THREE.MathUtils.degToRad(TUNE.hfov) / 2);
    let best = Infinity;
    for (const [a, b] of [[0, 5], [0, 17], [5, 17], [0, 9], [5, 9]]) {
      const Lw = dist3(w, a, b);
      const Li = Math.hypot((h.lm[a * 3] - h.lm[b * 3]) * vw, (h.lm[a * 3 + 1] - h.lm[b * 3 + 1]) * vh);
      if (Li > 4) best = Math.min(best, f * Lw / Li);
    }
    if (isFinite(best)) h.depth = h.depthF.filter(THREE.MathUtils.clamp(best, 0.12, 2.5), nowMs / 1000);

    // hand orientation in display space (mirror-aware, always right-handed)
    const mx = this.mirror ? -1 : 1;
    const P = i => new THREE.Vector3(mx * w[i * 3], -w[i * 3 + 1], -w[i * 3 + 2]);
    const a = P(5).sub(P(17)).normalize(), b = P(9).sub(P(0)).normalize();
    const c = new THREE.Vector3().crossVectors(a, b).normalize(); b.crossVectors(c, a).normalize();
    h.q.setFromRotationMatrix(new THREE.Matrix4().makeBasis(a, b, c));
  }

  // Render-rate smoothing: follow detection targets with a short time constant.
  sample(dt, nowMs = performance.now()) {
    const k = 1 - Math.exp(-dt / TUNE.follow);
    for (const h of this.hands) {
      if (h.firstSample) { h.view.set(h.lm); h.viewDepth = h.depth; h.viewQ.copy(h.q); h.firstSample = false; continue; }
      // dead-reckon between camera frames (removes the 30 Hz staircase); capped so dropouts never overshoot
      const age = Math.min(TUNE.predictMax, Math.max(0, nowMs / 1000 - h.detT) + TUNE.lead);
      const g = age / h.detDt;
      for (let i = 0; i < 63; i++) h.pred[i] = h.lm[i] + (h.lm[i] - h.prevLm[i]) * g;
      for (let i = 0; i < 63; i++) h.view[i] += (h.pred[i] - h.view[i]) * k;
      h.viewDepth += (h.depth - h.viewDepth) * k;
      h.viewQ.slerp(h.q, k);
    }
  }
}
export { v3 };
