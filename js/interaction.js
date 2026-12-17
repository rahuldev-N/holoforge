// HoloForge — interaction controller
// Unifies hands, mouse and touch into "pointers" and turns them into hologram manipulation.
import * as THREE from 'three';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
const damp = (k, dt) => 1 - Math.exp(-k * dt);
const PALM = [0, 5, 9, 13, 17];

export class Interaction {
  constructor(app) {
    this.app = app; this.stage = app.stage;
    this.ray = new THREE.Raycaster(); this.ray.firstHitOnly = true;   // BVH: nearest hit only
    this.state = new Map();          // pointer key → state
    this.mouse = new Map();          // active mouse/touch pointers
    this.hover = new Map();          // pointer key → part
    this.vis = { hands: [], charges: [], links: [] };
    this.rootT = { pos: new THREE.Vector3(0, -0.01, -0.55), quat: new THREE.Quaternion(), scale: 0.12 };
    this.spin = new THREE.Vector2();
    this.dual = null; this.palms = null; this.inspected = null; this.uiHover = new Map();
    this.depthGain = 1.6;
    this.gain = 1.4;                // hand motion → hologram motion: small, comfortable moves reach the whole space
    this._E = 0; this._eChange = 0; this._eDir = 1;
    this.bindMouse();
  }

  // ------------------------------------------------------------ scene/root
  resetView(instant = false) {
    const d = this.app.obj?.def;
    this.rootT.pos.set(0, this.stage.hasVideo ? -0.015 : 0, -0.55);
    this.rootT.scale = 0.12 * (d?.scale ?? 1);
    this.rootT.quat.setFromEuler(new THREE.Euler(d?.view?.[0] ?? 0.35, d?.view?.[1] ?? -0.5, 0, 'XYZ'));
    this.spin.set(0, 0);
    if (instant) { const s = this.stage; s.anchor.position.copy(this.rootT.pos); s.anchor.scale.setScalar(0.001); s.pivot.quaternion.copy(this.rootT.quat); }
  }
  modelWorldScale() { return this.stage.anchor.scale.x * (this.app.obj?.fit ?? 1); }

  // ------------------------------------------------------------ pointers
  buildPointers() {
    const st = this.stage, out = [];
    for (const h of this.app.tracker.hands) {
      const v = h.view, S = i => st.toScreen(v[i * 3], v[i * 3 + 1]);
      const pts = []; for (let i = 0; i < 21; i++) pts.push(S(i));
      const t = pts[4], ix = pts[8], md = pts[12];
      const useMid = h.mid;
      const f = useMid ? md : ix;
      let ax = 0, ay = 0; for (const i of PALM) { ax += pts[i][0]; ay += pts[i][1]; } ax /= 5; ay /= 5;
      // how close the palm is to the camera frame's edge (tracking fails when fingers leave the frame)
      const ux = (v[0] + v[27]) / 2, uy = (v[1] + v[28]) / 2, edge = Math.min(ux, 1 - ux, uy, 1 - uy);
      const side = edge === uy ? 'top' : edge === 1 - uy ? 'bottom' : ((edge === ux) !== st.mirror ? 'left' : 'right');
      out.push({ key: 'h' + h.id, kind: 'hand', hand: h, pts, edge, side, x: (t[0] + f[0]) / 2, y: (t[1] + f[1]) / 2, ax, ay, depth: h.viewDepth, q: h.viewQ, pinch: h.pinch, mid: h.mid, pinchP: Math.max(h.pinchP, h.midP), pose: h.pose });
    }
    for (const [id, m] of this.mouse) out.push({ key: 'm' + id, kind: 'mouse', x: m.x, y: m.y, ax: m.x, ay: m.y, depth: null, q: null, pinch: m.down, mid: false, button: m.button, pinchP: m.down ? 1 : 0, wheel: m.wheel, m });
    return out;
  }

  // ------------------------------------------------------------ picking
  pickables() {
    const obj = this.app.obj; if (!obj) return [];
    const list = [];
    for (const p of obj.parts) { if (this.inspected && p !== this.inspected) continue; for (const m of p.meshes) list.push(m); }
    return list;
  }
  pick(x, y) {
    const st = this.stage, obj = this.app.obj; if (!obj) return null;
    this.ray.setFromCamera(new THREE.Vector2(x / st.W * 2 - 1, -(y / st.H * 2 - 1)), st.camera);
    const hits = this.ray.intersectObjects(this.pickables(), false);
    for (const h of hits) { const p = h.object.userData.partRef; if (p && p.dim > 0.5) return p; }
    // forgiving fallback: nearest part whose projected bounds are close to the finger
    let best = null, bd = Infinity; const pxPerM = (st.H / 2) / st.tanV, ws = this.modelWorldScale();
    for (const p of obj.parts) {
      if (this.inspected && p !== this.inspected) continue;
      p.obj.getWorldPosition(_v); const d = -_v.z; if (d <= 0.02) continue;
      const [sx, sy] = st.toScreenFromWorld(_v);
      const rpx = p.radius * ws * p.obj.scale.x / d * pxPerM;
      const dist = Math.hypot(sx - x, sy - y);
      if (dist < Math.min(rpx * 0.8, 160) + 22 && dist / (rpx + 1) < bd) { bd = dist / (rpx + 1); best = p; }
    }
    return best;
  }

  uiTarget(x, y) {
    const el = document.elementFromPoint(x, y); if (!el) return null;
    if (el.tagName === 'CANVAS') return null;
    return el.closest('input[type=range]') || el.closest('.slider')?.querySelector('input') || el.closest('.ctl')?.querySelector('input[type=range]') || el.closest('button, .card, [data-pinch]');
  }

  // ------------------------------------------------------------ main update
  update(dt, now) {
    const app = this.app, st = this.stage;
    const pointers = this.buildPointers();
    const seen = new Set();
    this.vis.hands = []; this.vis.charges = []; this.vis.links = []; this.vis.edge = null;

    for (const p of pointers) {
      seen.add(p.key);
      let s = this.state.get(p.key);
      if (!s) { s = { mode: 'idle', was: false, wasMid: false, hold: {} }; this.state.set(p.key, s); }
      const active = p.pinch || p.mid;
      // stable drag cursor: once pinched, follow the palm (fingertips drift while pinching)
      const G = p.kind === 'hand' && s.mode !== 'dual' ? this.gain : 1;
      if (active && s.c0) { p.cx = s.c0[0] + (p.ax - s.a0[0]) * G; p.cy = s.c0[1] + (p.ay - s.a0[1]) * G; } else { p.cx = p.x; p.cy = p.y; }
      // edges
      if (p.pinch && !s.was) this.onPinchStart(p, s);
      if (!p.pinch && s.was) this.onPinchEnd(p, s);
      if (p.mid && !s.wasMid) this.onMidStart(p, s);
      s.was = p.pinch; s.wasMid = p.mid;
      if (p.pinch) this.onPinchMove(p, s, dt);
      if (p.kind === 'mouse' && !p.pinch) this.mouseHoverOnly(p);
      // hover (not while pinching)
      if (!active) {
        const ui = p.kind === 'hand' ? this.uiTarget(p.x, p.y) : null;
        this.setUiHover(p.key, ui);
        this.hover.set(p.key, ui ? null : (app.screen === 'scene' ? this.pick(p.x, p.y) : null));
      }
      if (p.kind === 'hand') { this.handHolds(p, s, now, dt); this.vis.hands.push({ p, s, hover: this.hover.get(p.key) }); if (p.edge < 0.075 && (!this.vis.edge || p.edge < this.vis.edge.edge)) this.vis.edge = { edge: p.edge, side: p.side }; }
      p.m && (p.m.wheel = 0);
    }
    // pointers that vanished = release
    for (const [k, s] of this.state) if (!seen.has(k)) { if (s.was) this.onPinchEnd({ key: k }, s); this.setUiHover(k, null); this.state.delete(k); this.hover.delete(k); }

    this.twoPalms(pointers.filter(p => p.kind === 'hand'), now);
    this.updateDual(pointers);
    // inertia spin
    if (![...this.state.values()].some(s => s.mode === 'rotate' || s.mode === 'dual')) {
      if (this.spin.lengthSq() > 1e-6) {
        _q.setFromAxisAngle(Y, this.spin.x * dt); _q2.setFromAxisAngle(X, this.spin.y * dt);
        this.rootT.quat.premultiply(_q2).premultiply(_q).normalize();
        this.spin.multiplyScalar(Math.exp(-dt * 2.0));
      }
    }
    // root follow
    const a = st.anchor, k = damp(16, dt);
    a.position.lerp(this.rootT.pos, k);
    a.scale.setScalar(a.scale.x + (this.rootT.scale - a.scale.x) * damp(12, dt));
    st.pivot.quaternion.slerp(this.rootT.quat, k);
    st.scene.updateMatrixWorld();
    this.updateParts(dt, now);
  }

  // ------------------------------------------------------------ pinch handlers
  onPinchStart(p, s) {
    const app = this.app, st = this.stage;
    s.c0 = [p.x, p.y]; s.a0 = [p.ax, p.ay]; s.last = [p.x, p.y]; s.d0 = p.depth;
    if (p.kind === 'hand') { const ui = this.uiTarget(p.x, p.y); if (ui) return this.startUi(p, s, ui); }
    if (app.screen !== 'scene') { s.mode = 'none'; return; }
    if (p.kind === 'mouse' && p.button === 2) { s.mode = 'pan'; s.pan0 = this.rootT.pos.clone(); s.panD = -this.rootT.pos.z; return; }
    if (this.inspected) { s.mode = 'inspectRot'; app.sfx.tick(); return; }
    const part = this.hover.get(p.key) || this.pick(p.x, p.y);
    const others = [...this.state.entries()].filter(([k, o]) => k !== p.key && (o.mode === 'rotate' || o.mode === 'dual'));
    if (part && part.mode !== 'held') return this.startGrab(p, s, part);
    if (others.length) { s.mode = 'dual'; this.dual = null; return; }
    s.mode = 'rotate'; this.spin.set(0, 0);
  }

  startUi(p, s, el) {
    s.mode = 'ui'; s.el = el;
    if (el.matches('input[type=range]')) { s.mode = 'uiRange'; this.setRange(el, p.x); }
    else { el.classList.add('hand-press'); setTimeout(() => el.classList.remove('hand-press'), 180); el.click(); this.app.sfx.tick(); }
  }
  setRange(el, x) {
    const r = el.getBoundingClientRect(), t = THREE.MathUtils.clamp((x - r.left - 8) / (r.width - 16), 0, 1);
    const min = +el.min, max = +el.max, step = +el.step || 0.001;
    el.value = Math.round((min + t * (max - min)) / step) * step; el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  setUiHover(key, el) {
    const prev = this.uiHover.get(key); if (prev === el) return;
    if (prev) prev.classList.remove('hand-hover');
    const target = el && (el.closest('.slider, .ctl') || el); if (target) target.classList.add('hand-hover');
    this.uiHover.set(key, target || null); if (prev && prev !== target) prev.classList.remove('hand-hover');
  }

  startGrab(p, s, part) {
    const st = this.stage; s.mode = 'grab'; s.part = part; part.mode = 'held'; part.grabbedBy = p.key;
    part.obj.getWorldPosition(_v); s.W0 = _v.clone(); s.pd0 = -_v.z;
    const [sx, sy] = st.toScreenFromWorld(_v); s.off = [sx - p.x, sy - p.y];
    part.obj.getWorldQuaternion(_q); s.Q0 = _q.clone(); s.hq0 = p.q ? p.q.clone() : null; s.wheelD = 0;
    s.prevLocal = part.obj.position.clone(); s.hist = [];
    if (!part.free) part.free = { p: part.obj.position.clone(), q: part.obj.quaternion.clone(), s: part.obj.scale.clone() };
    part.vel.set(0, 0, 0);
    this.app.sfx.grab(); this.app.ui.flashPart(part, 'Holding');
  }

  onPinchMove(p, s, dt) {
    const st = this.stage;
    if (s.mode === 'uiRange') return this.setRange(s.el, p.x);
    if (s.mode === 'rotate' || s.mode === 'inspectRot') {
      const dx = p.cx - s.last[0], dy = p.cy - s.last[1]; s.last = [p.cx, p.cy];
      const yaw = dx * 0.0095, pitch = dy * 0.0095;
      if (s.mode === 'inspectRot' && this.inspected) {
        const ip = this.inspected; _q.setFromAxisAngle(Y, yaw); _q2.setFromAxisAngle(X, pitch); ip.inspectQ.premultiply(_q2).premultiply(_q); ip.inspectUser = performance.now();
      } else {
        _q.setFromAxisAngle(Y, yaw); _q2.setFromAxisAngle(X, pitch);
        this.rootT.quat.premultiply(_q2).premultiply(_q).normalize();
        const inst = new THREE.Vector2(yaw / Math.max(dt, 1e-3), pitch / Math.max(dt, 1e-3));
        this.spin.lerp(inst, 0.35);
      }
      return;
    }
    if (s.mode === 'pan') {
      const d = s.panD; const a = st.toWorld(s.c0[0], s.c0[1], d), b = st.toWorld(p.cx, p.cy, d);
      this.rootT.pos.copy(s.pan0).add(b.sub(a)); return;
    }
    if (s.mode === 'grab') {
      const part = s.part, model = this.app.obj.model;
      let d;
      if (p.kind === 'hand') d = s.pd0 + (p.depth - s.d0) * this.depthGain;
      else { s.wheelD += (p.wheel || 0) * -0.00035; d = s.pd0 + s.wheelD; }
      d = THREE.MathUtils.clamp(d, 0.14, 1.6);
      const W = st.toWorld(p.cx + s.off[0], p.cy + s.off[1], d);
      let Q = s.Q0.clone();
      if (p.q && s.hq0 && this.app.settings.twist) { _q.copy(p.q).multiply(_q2.copy(s.hq0).invert()); Q = _q.clone().multiply(s.Q0); }
      if (p.kind === 'mouse' && p.m.shift) { // shift-drag = turn the part
        s.rot = s.rot || new THREE.Quaternion(); const dx = p.cx - s.last[0], dy = p.cy - s.last[1];
        s.rot.premultiply(_q.setFromAxisAngle(Y, dx * 0.012)).premultiply(_q2.setFromAxisAngle(X, dy * 0.012)); s.off = [s.off[0] - dx, s.off[1] - dy];
      }
      s.last = [p.cx, p.cy];
      if (s.rot) Q = s.rot.clone().multiply(Q);
      model.updateWorldMatrix(true, false);
      const local = model.worldToLocal(W.clone());
      model.getWorldQuaternion(_q2); const lq = _q2.invert().multiply(Q);
      // position history for throws: release velocity skips the last ~70 ms (fingers unclenching)
      const now = performance.now(); s.hist.push([now, local.clone()]); while (s.hist.length && now - s.hist[0][0] > 320) s.hist.shift();
      s.prevLocal.copy(local);
      part.free.p.copy(local); part.free.q.copy(lq);
      this.vis.links.push({ part, x: p.cx, y: p.cy });
    }
  }

  onPinchEnd(p, s) {
    if (s.mode === 'grab' && s.part) {
      const part = s.part; part.grabbedBy = null;
      const now = performance.now(), win = (s.hist || []).filter(([t]) => now - t > 45 && now - t < 260);
      part.vel.set(0, 0, 0);
      if (win.length >= 2) { const [t0, p0] = win[0], [t1, p1] = win[win.length - 1]; if (t1 - t0 > 30) part.vel.copy(p1).sub(p0).divideScalar((t1 - t0) / 1000).multiplyScalar(0.65); }
      if (part.vel.length() < 0.6 / this.app.obj.fit) part.vel.set(0, 0, 0);   // gentle release = place, fast flick = throw
      const home = part.home.p.clone().addScaledVector(part.explode, part.e);
      const snap = part.free.p.distanceTo(home) < Math.max(part.radius * 0.55, 0.14 / this.app.obj.fit) && part.vel.length() < 2.5 / this.app.obj.fit;
      if (snap) { part.mode = 'home'; part.free = null; part.pulse = 1; this.app.sfx.snap(); this.app.ui.toast(`${part.name} locked in`); }
      else {
        part.mode = 'free'; part.vel.clampLength(0, 6 / this.app.obj.fit); this.app.sfx.release();
        // a throw tumbles: spin axis ⟂ to the flight direction, rate ∝ speed
        part.av = part.av || new THREE.Vector3(); part.av.crossVectors(Y, part.vel).multiplyScalar(this.app.obj.fit * 1.4).clampLength(0, 9);
      }
    }
    if (s.mode === 'rotate' || s.mode === 'dual') this.dual = null;
    s.mode = 'idle'; s.part = null; s.c0 = null; s.el = null; s.rot = null;
  }

  onMidStart(p, s) {
    if (this.app.screen !== 'scene') return;
    if (this.inspected) return this.endInspect();
    const part = this.hover.get(p.key) || this.pick(p.x, p.y);
    if (part) this.inspect(part);
  }

  inspect(part) {
    if (this.inspected) this.endInspect(true);
    for (const s of this.state.values()) if (s.mode === 'grab') this.onPinchEnd({}, s);
    this.inspected = part; part.mode = 'inspect';
    part.obj.getWorldQuaternion(_q); part.inspectQ = _q.clone(); part.inspectUser = 0;
    this.app.sfx.inspect(); this.app.ui.showPart(part, 'Inspecting', true);
  }
  endInspect(silent) {
    const p = this.inspected; if (!p) return; this.inspected = null;
    p.mode = p.free ? 'free' : 'home'; this.app.ui.showPart(null);
    if (!silent) this.app.sfx.release();
  }

  // ------------------------------------------------------------ two hands
  updateDual(pointers) {
    const ds = pointers.filter(p => this.state.get(p.key)?.mode === 'dual' || (this.state.get(p.key)?.mode === 'rotate' && pointers.some(o => o !== p && this.state.get(o.key)?.mode === 'dual')));
    if (ds.length < 2) {
      // lone survivor of a dual becomes a rotator again
      for (const p of ds) { const s = this.state.get(p.key); s.mode = 'rotate'; s.c0 = [p.cx, p.cy]; s.a0 = [p.ax, p.ay]; s.last = [p.cx, p.cy]; }
      this.dual = null; return;
    }
    const [A, B] = ds; for (const p of ds) this.state.get(p.key).mode = 'dual';
    const depthOf = p => p.depth ?? -this.rootT.pos.z;
    const wA = this.stage.toWorld(A.cx, A.cy, depthOf(A)), wB = this.stage.toWorld(B.cx, B.cy, depthOf(B));
    if (!this.dual) { for (const p of ds) { const s = this.state.get(p.key); s.c0 = [p.cx, p.cy]; s.a0 = [p.ax, p.ay]; }
      this.dual = { a0: wA, b0: wB, pos0: this.rootT.pos.clone(), q0: this.rootT.quat.clone(), s0: this.rootT.scale }; this.spin.set(0, 0); this.app.sfx.tick(); }
    const D = this.dual;
    const v0 = D.b0.clone().sub(D.a0), v = wB.clone().sub(wA); v0.z *= 0.45; v.z *= 0.45;
    const ratio = v.length() / Math.max(1e-4, v0.length());
    this.rootT.scale = THREE.MathUtils.clamp(D.s0 * ratio, 0.03, 0.6);
    _q.setFromUnitVectors(v0.clone().normalize(), v.clone().normalize());
    this.rootT.quat.copy(_q).multiply(D.q0).normalize();
    const mid0 = D.a0.clone().add(D.b0).multiplyScalar(0.5), mid = wA.clone().add(wB).multiplyScalar(0.5);
    this.rootT.pos.copy(D.pos0).add(mid.sub(mid0));
    this.rootT.pos.z = THREE.MathUtils.clamp(this.rootT.pos.z, -1.8, -0.18);
    this.vis.dual = [[A.cx, A.cy], [B.cx, B.cy], ratio];
  }

  // two open palms: spread = disassemble, close = assemble (continuous)
  twoPalms(hands, now) {
    const open = hands.filter(p => p.pose === 'open' && !p.pinch && !p.mid && now - p.hand.poseSince > 180);
    if (open.length === 2 && this.app.screen === 'scene') {
      const [A, B] = open, d = Math.hypot(A.ax - B.ax, A.ay - B.ay);
      if (!this.palms) this.palms = { d0: d, e0: this.app.explodeTarget };
      const e = THREE.MathUtils.clamp(this.palms.e0 + (d - this.palms.d0) / (this.stage.W * 0.35), 0, 1);
      this.app.setExplode(e, true);
      this.vis.palms = [[A.ax, A.ay], [B.ax, B.ay], e];
    } else { this.palms = null; this.vis.palms = null; }
  }

  // held poses: fist = reassemble, peace = pause sim
  handHolds(p, s, now) {
    const defs = { fist: { t: 650, label: 'Reassemble', act: () => this.app.reassemble() }, peace: { t: 800, label: 'Pause / resume', act: () => this.app.togglePause() } };
    const pose = p.pose, d = defs[pose];
    if (!d || p.pinch || p.mid || this.app.screen !== 'scene') { s.holdPose = null; return; }
    if (s.holdPose !== pose) { s.holdPose = pose; s.holdT = now; s.fired = false; }
    const prog = (now - s.holdT) / d.t;
    if (!s.fired) {
      this.vis.charges.push({ x: p.ax, y: p.ay - 70, p: Math.min(1, prog), label: d.label });
      if (prog >= 1) { s.fired = true; d.act(); }
    }
  }

  // ------------------------------------------------------------ parts animation
  updateParts(dt, now) {
    const obj = this.app.obj; if (!obj) return;
    const E = this.app.explodeTarget, st = this.stage;
    const hovered = new Set([...this.hover.values()].filter(Boolean));
    let mq = null, ws = null;
    // Explode/assemble choreography. A big jump (button, key, fist) plays as a cascade: outer parts
    // leave first on explode, inner parts settle first on assemble. Continuous palm-spread follows live.
    if (Math.abs(E - this._E) > 0.25) { this._eChange = now; this._eDir = Math.sign(E - this._E); }
    this._E = E;
    if (!obj._ranked) { const r = [...obj.parts].sort((a, b) => b.explode.length() - a.explode.length()); r.forEach((p, i) => { p.rank = r.length > 1 ? i / (r.length - 1) : 0; p.ev = 0; p.pulse = 0; }); obj._ranked = true; }
    const cascade = Math.min(0.42, 0.03 * obj.parts.length);
    for (const p of obj.parts) {
      // critically-underdamped spring (ζ≈0.72): quick, with a small, physical-feeling settle
      const delay = (this._eDir > 0 ? p.rank : 1 - p.rank) * cascade * 1000;
      const target = now - this._eChange >= delay ? E : p.eHold ?? p.e;
      if (now - this._eChange >= delay) p.eHold = E;
      const w = 9 + (1 - p.rank) * 2, z = 0.72;
      for (let n = 0, h = dt / 2; n < 2; n++) { p.ev += (w * w * (target - p.e) - 2 * z * w * p.ev) * h; p.e += p.ev * h; }
      p.pulse = Math.max(0, (p.pulse || 0) - dt * 3);
      let tp, tq, ts, k = 10;
      if (p.mode === 'home') {
        // travel along a gentle arc (lift ∝ sin πe) and lean into the motion, like a real part being drawn out
        const e = p.e, len = p.explode.length();
        tp = _v.copy(p.home.p).addScaledVector(p.explode, e); tp.y += Math.sin(Math.PI * THREE.MathUtils.clamp(e, 0, 1)) * len * 0.14;
        const lean = THREE.MathUtils.clamp(p.ev * 0.06, -0.12, 0.12);
        if (Math.abs(lean) > 1e-3 && len > 1e-6) { _v2.crossVectors(Y, p.explode).normalize(); if (_v2.lengthSq() < 0.5) _v2.set(1, 0, 0); tq = _q3.setFromAxisAngle(_v2, lean).multiply(p.home.q); } else tq = p.home.q;
        ts = (1 + (p.explodeScale - 1) * e) * (1 + 0.07 * Math.sin(p.pulse * Math.PI));
        k = 22;
      } else if (p.mode === 'free' || p.mode === 'held') {
        if (p.mode === 'free') {
          p.free.p.addScaledVector(p.vel, dt); p.vel.multiplyScalar(Math.exp(-dt * 3.2));
          if (p.av && p.av.lengthSq() > 1e-4) { _q.setFromAxisAngle(_v2.copy(p.av).normalize(), p.av.length() * dt); p.free.q.premultiply(_q); p.av.multiplyScalar(Math.exp(-dt * 2.2)); }
        }
        tp = p.free.p; tq = p.free.q; ts = p.free.s.x; k = p.mode === 'held' ? 70 : 12;
      } else if (p.mode === 'inspect') {
        if (!mq) { obj.model.updateWorldMatrix(true, false); mq = obj.model.getWorldQuaternion(new THREE.Quaternion()).invert(); ws = this.modelWorldScale(); }
        const W = st.toWorld(st.W * 0.5, st.H * 0.48, 0.34);
        tp = obj.model.worldToLocal(W.clone());
        if (now - (p.inspectUser || 0) > 1500) p.inspectQ.premultiply(_q.setFromAxisAngle(Y, dt * 0.45));
        tq = mq.clone().multiply(p.inspectQ);
        ts = 0.075 / (p.radius * ws); k = 7;
      }
      const f = damp(k, dt);
      p.obj.position.lerp(tp, f); p.obj.quaternion.slerp(tq, f);
      const sc = p.obj.scale.x + (ts - p.obj.scale.x) * f; p.obj.scale.setScalar(sc);
      // highlight + dimming
      const hiT = Math.max(p.mode === 'held' ? 1.0 : p.mode === 'inspect' ? 0.35 : hovered.has(p) ? 0.75 : 0, (p.pulse || 0) * 0.9);
      p.hi += (hiT - p.hi) * damp(14, dt);
      const dimT = this.inspected && p !== this.inspected ? 0.12 : 1;
      p.dim += (dimT - p.dim) * damp(8, dt);
      for (const m of p.meshes) {
        const u = m.userData.holo?.uniforms; if (u) { u.uHi.value = p.hi; u.uOpacity.value = p.dim; }
        const sm = m.userData.solid; if (sm) {
          if (sm.emissive && sm.userData.baseEmissive) sm.emissive.copy(sm.userData.baseEmissive).lerp(new THREE.Color('#ff9b3d'), p.hi * 0.5);
          const op = sm.userData.baseOpacity * p.dim, tr = sm.userData.baseTransparent || p.dim < 0.98;
          if (tr !== sm.transparent) { sm.transparent = tr; sm.needsUpdate = true; } sm.opacity = op;
        }
        const el = m.userData.edgeLine; if (el) { el.material.opacity = (0.32 + p.hi * 0.5) * p.dim; el.material.color.set(p.hi > 0.4 ? '#ffb06a' : '#5ef2ff'); }
      }
    }
  }

  // ------------------------------------------------------------ mouse & touch
  bindMouse() {
    const el = this.stage.renderer.domElement;
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('pointerdown', e => {
      el.setPointerCapture(e.pointerId);
      this.mouse.set(e.pointerId, { x: e.clientX, y: e.clientY, down: true, button: e.button, shift: e.shiftKey, wheel: 0, touch: e.pointerType === 'touch' });
    });
    el.addEventListener('pointermove', e => {
      let m = this.mouse.get(e.pointerId);
      if (!m) { if (e.pointerType !== 'mouse') return; m = { x: 0, y: 0, down: false, button: 0, wheel: 0 }; this.mouse.set(e.pointerId, m); }
      m.x = e.clientX; m.y = e.clientY; m.shift = e.shiftKey;
    });
    const up = e => { const m = this.mouse.get(e.pointerId); if (!m) return; m.down = false; if (e.pointerType !== 'mouse') setTimeout(() => this.mouse.delete(e.pointerId), 0); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { const m = this.mouse.get(e.pointerId); if (m && !m.down) this.mouse.delete(e.pointerId); } });
    el.addEventListener('wheel', e => {
      e.preventDefault();
      const grabbing = [...this.state.values()].some(s => s.mode === 'grab' && s.part && s.part.grabbedBy?.startsWith('m'));
      if (grabbing) { for (const m of this.mouse.values()) m.wheel = (m.wheel || 0) + e.deltaY; }
      else this.rootT.scale = THREE.MathUtils.clamp(this.rootT.scale * Math.exp(-e.deltaY * 0.0012), 0.03, 0.6);
    }, { passive: false });
    el.addEventListener('dblclick', e => {
      if (this.inspected) return this.endInspect();
      const p = this.pick(e.clientX, e.clientY); if (p) this.inspect(p);
    });
  }
  mouseHoverOnly() {}
}
