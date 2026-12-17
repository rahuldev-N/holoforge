// HoloForge — app core
import * as THREE from 'three';
import { Stage } from './stage.js';
import { HandTracker } from './tracker.js';
import { Interaction } from './interaction.js';
import { Overlay } from './overlay.js';
import { UI, fill } from './ui.js';
import { Sfx } from './audio.js';
import { HandOccluder } from './occlusion.js';
import { SHARED } from './materials.js';
import { prepareModel } from './builder.js';
import { MODELS } from './models/index.js';

const $ = id => document.getElementById(id);

class App {
  constructor() {
    this.video = $('cam');
    this.settings = { mode: 'holo', twist: true, showHands: true };
    this.stage = new Stage($('stage'), this.video);
    this.tracker = new HandTracker(this.video);
    this.sfx = new Sfx();
    this.ui = new UI(this);
    this.interaction = new Interaction(this);
    this.overlay = new Overlay($('overlay'));
    this.occluder = new HandOccluder(this.stage, this.tracker);
    this.occluder.onNotice = (msg, mode) => { this.ui.toast(msg, 3000); if (mode) this.setOcclusion(mode, true); };
    this.obj = null; this.screen = 'launcher'; this.explodeTarget = 0; this.paused = false; this.cut = 0;
    this.camState = 'off'; // off | on | denied | disabled
    this.clipPlane = new THREE.Plane();
    this.refreshLauncher();
    this.bindImport();
    this.bindUi(); this.bindKeys();
    this.last = performance.now(); this.fps = 0; this.simT = 0;
    // query-string helpers for testing / sharing: ?object=gpu&nocam
    const q = new URLSearchParams(location.search);
    if (q.has('nocam')) $('optMouse').checked = true;
    const auto = MODELS.find(m => m.id === q.get('object')); if (auto) this.open(auto);
    if (q.get('glb')) this.importUrl(q.get('glb'));
    requestAnimationFrame(t => this.loop(t));
    window.__holo = this;
  }

  // ------------------------------------------------ GLB / glTF import
  async refreshLauncher() {
    let recents = [];
    try { recents = await (await import('./importer.js')).listRecents(); } catch (e) { console.warn(e); }
    this.ui.buildLauncher(MODELS, def => this.open(def), {
      recents, onImport: () => $('fileIn').click(),
      onRecent: async r => { try { const imp = await import('./importer.js'); const buf = await imp.getRecent(r.name); if (!buf) throw new Error('Not found'); await this.importFiles([new File([buf], r.name)], false); } catch (e) { this.importFailed(e); } },
      onDeleteRecent: async r => { await (await import('./importer.js')).deleteRecent(r.name); this.refreshLauncher(); },
    });
  }
  bindImport() {
    $('fileIn').addEventListener('change', e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) this.importFiles(f); });
    let depth = 0; const drop = $('drop'), has = e => [...(e.dataTransfer?.types || [])].includes('Files');
    addEventListener('dragenter', e => { if (!has(e)) return; e.preventDefault(); depth++; drop.classList.remove('hidden'); });
    addEventListener('dragleave', e => { if (!has(e)) return; depth = Math.max(0, depth - 1); if (!depth) drop.classList.add('hidden'); });
    addEventListener('dragover', e => { if (has(e)) e.preventDefault(); });
    addEventListener('drop', e => { if (!has(e)) return; e.preventDefault(); depth = 0; drop.classList.add('hidden'); const f = [...e.dataTransfer.files]; if (f.length) this.importFiles(f); });
  }
  async importFiles(files, remember = true) {
    const prev = this.screen; this.screen = 'loading'; this.ui.show('loader');
    try {
      const imp = await import('./importer.js');
      const { gltf, meta } = await imp.loadFiles(files, this.stage.renderer, (t, p) => this.ui.loading(t, p));
      this.ui.loading('Detecting parts…', 0.8); await new Promise(r => setTimeout(r, 20));
      const def = imp.makeImportDef(gltf, meta);
      if (remember && meta.buf) imp.saveRecent(meta.file, meta.buf).then(() => this.refreshLauncher());
      await this.open(def);
      this.ui.toast(`${def.name}: ${this.obj.parts.length} parts (${def.strategy})`, 4000);
    } catch (e) { this.importFailed(e, prev); }
  }
  async importUrl(url) {
    this.screen = 'loading'; this.ui.show('loader');
    try { const imp = await import('./importer.js'); const { gltf, meta } = await imp.loadUrl(url, this.stage.renderer, (t, p) => this.ui.loading(t, p)); await this.open(imp.makeImportDef(gltf, meta)); }
    catch (e) { this.importFailed(e); }
  }
  importFailed(e, prev) {
    console.warn('import failed', e);
    const back = prev === 'scene' && this.obj ? 'scene' : 'launcher'; this.screen = back; this.ui.show(back);
    this.ui.toast(`Import failed: ${String(e?.message || e).slice(0, 90)}`, 5000);
  }

  // ------------------------------------------------ camera + tracking
  async startCamera() {
    if ($('optMouse').checked) { this.camState = 'disabled'; return; }
    if (this.camState === 'on') return;
    const rear = $('optRear').checked;
    try {
      this.ui.loading('Requesting camera…', 0.05);
      let stream;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: rear ? 'environment' : 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } } }); }
      catch (e) { if (e.name === 'NotAllowedError' || e.name === 'SecurityError') throw e; stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false }); }
      this.video.srcObject = stream; await this.video.play();
      await new Promise(r => this.video.videoWidth ? r() : this.video.addEventListener('loadedmetadata', r, { once: true }));
      this.camState = 'on'; this.stage.setVideo(true);
      // Mirror: trust the track's own facingMode over the checkbox; many laptop drivers pre-flip the stream,
      // which no image analysis can detect, so the user's choice is remembered per camera.
      const track = stream.getVideoTracks()[0], st = track?.getSettings?.() || {};
      this.camKey = track?.label || st.deviceId || 'default';   // label is stable; deviceIds can rotate
      const prefs = this.mirrorPrefs(), saved = prefs[this.camKey] ?? prefs.__last;
      const auto = st.facingMode ? st.facingMode !== 'environment' : !rear;
      this.setMirror(saved ?? auto, false, true);
      if (saved === undefined) this._mirrorHint = true;
      if (!this.tracker.ready) await this.tracker.init((t, p) => this.ui.loading(t, p));
      if (this.occluder.mode === 'off' && !this._occlSet) this.setOcclusion(this.tracker.delegate === 'GPU' ? 'precise' : 'shape', true);
    } catch (e) {
      console.warn('camera/tracking unavailable', e);
      this.camState = 'denied'; this.stage.setVideo(false);
      this.ui.toast('Camera unavailable — mouse & touch mode', 3200);
    }
  }

  async open(def) {
    this.screen = 'loading'; this.ui.show('loader'); this.ui.loading('Initialising…', 0.02);
    await this.startCamera();
    this.ui.loading(`Building ${def.name}…`, 0.95);
    await new Promise(r => setTimeout(r, 30));
    this.load(def);
    this.screen = 'scene'; this.ui.show('scene'); $('bFlip').hidden = this.camState !== 'on';
    const st = this.camState === 'on' ? [`Hand tracking · ${this.tracker.delegate}`, 'on'] : ['Mouse / touch mode', 'warn'];
    this.ui.status(...st);
    if (this._mirrorHint && this.camState === 'on') { this._mirrorHint = false; this._helped = true; setTimeout(() => this.screen === 'scene' && this.ui.toast('Raise your RIGHT hand. If it shows on the left, press Mirror (F)', 6000), 400); }
    if (!this._helped) { this._helped = true; this.ui.toast(this.camState === 'on' ? 'Raise a hand — pinch a part to grab it' : 'Drag parts · drag space to rotate · wheel to zoom', 3500); }
  }

  load(def) {
    if (this.obj) { this.stage.pivot.remove(this.obj.model); this.obj.model.traverse(o => { o.geometry?.dispose?.(); if (o.userData.holo) o.userData.holo.dispose(); if (o.userData.solid) { const sm = o.userData.solid; if (this.obj.def.imported) for (const k in sm) if (sm[k]?.isTexture) sm[k].dispose(); sm.dispose(); } }); }
    this.interaction.inspected = null; this.interaction.state.clear();
    const obj = prepareModel(def); this.obj = obj;
    obj.sim.params = obj.sim.params || {};
    this.stage.pivot.add(obj.model);
    this.explodeTarget = 0; $('exp').value = 0; fill($('exp')); this.cut = 0; $('cut').value = 0; fill($('cut'));
    this.applyMode(); this.interaction.resetView(true); this.ui.buildSim(obj); this.ui.showPart(null);
    this.paused = false; $('bPause').textContent = 'Pause';
  }

  // ------------------------------------------------ actions
  setExplode(v, fromGesture) {
    const prev = this.explodeTarget; this.explodeTarget = v; $('exp').value = v; fill($('exp'));
    if (Math.abs(v - prev) > 0.25 || (fromGesture && ((prev < 0.5) !== (v < 0.5)))) this.sfx.whoosh();
  }
  explodeToggle() { this.setExplode(this.explodeTarget > 0.5 ? 0 : 1); this.ui.toast(this.explodeTarget > 0.5 ? 'Disassembled' : 'Assembled'); }
  reassemble() {
    if (!this.obj) return;
    this.interaction.endInspect(true);
    for (const p of this.obj.parts) { if (p.mode !== 'held') { p.mode = 'home'; p.free = null; p.vel.set(0, 0, 0); } }
    this.setExplode(0); this.sfx.snap(); this.ui.toast('Reassembled');
  }
  togglePause() { this.paused = !this.paused; $('bPause').textContent = this.paused ? 'Resume' : 'Pause'; this.ui.toast(this.paused ? 'Simulation paused' : 'Simulation running'); this.sfx.tick(); }
  applyMode() {
    const holo = this.settings.mode === 'holo';
    this.obj?.model.traverse(o => { if (o.userData.holo) o.material = holo ? o.userData.holo : o.userData.solid; if (o.userData.edgeLine) o.userData.edgeLine.visible = holo; });
    // solid: only emissive FX bloom. Imported glTF is authored for a tone-mapped PBR viewer → Khronos PBR Neutral
    const imp = !holo && !!this.obj?.def.imported;
    this.stage.bloom.threshold = holo ? 0.86 : imp ? 6 : 1.0;
    this.stage.renderer.toneMapping = imp ? THREE.NeutralToneMapping : THREE.NoToneMapping;
    $('bMode').textContent = holo ? 'Holo' : 'Solid'; $('bMode').classList.toggle('on', !holo);
  }
  mirrorPrefs() { try { return JSON.parse(localStorage.getItem('holoforge.mirror') || '{}'); } catch (e) { return {}; } }
  setMirror(m, save = true, quiet = false) {
    this.stage.setMirror(m); this.tracker.mirror = m;
    if (save) { const p = this.mirrorPrefs(); p[this.camKey || 'default'] = m; p.__last = m; try { localStorage.setItem('holoforge.mirror', JSON.stringify(p)); } catch (e) { /* private mode */ } }
    $('bFlip').textContent = m ? 'Mirror on' : 'Mirror off'; $('bFlip').classList.toggle('on', m);
    if (!quiet) { this.ui.toast(m ? 'Mirror on: your right hand appears on the right' : 'Mirror off: camera shown as-is', 2800); this.sfx.tick(); }
  }
  setOcclusion(mode, quiet) {
    this._occlSet = true; this.occluder.setMode(mode);
    const label = { precise: 'Occlusion: precise', shape: 'Occlusion: shape', off: 'Occlusion off' }[mode];
    $('bOcc').textContent = label; $('bOcc').classList.toggle('on', mode !== 'off');
    if (!quiet) this.ui.toast(mode === 'precise' ? 'Hands occlude holograms (skin-accurate edges)' : mode === 'shape' ? 'Hands occlude holograms (fast mode)' : 'Hand occlusion off');
  }
  backToLauncher() { this.interaction.endInspect(true); this.screen = 'launcher'; this.ui.show('launcher'); }

  bindUi() {
    $('bMode').onclick = () => { this.settings.mode = this.settings.mode === 'holo' ? 'solid' : 'holo'; this.applyMode(); };
    $('bBloom').onclick = () => { this.stage.bloomOn = !this.stage.bloomOn; $('bBloom').textContent = this.stage.bloomOn ? 'Glow on' : 'Glow off'; };
    $('bSound').onclick = () => { this.sfx.enable(!this.sfx.on); $('bSound').textContent = this.sfx.on ? 'Sound on' : 'Sound off'; $('bSound').classList.toggle('on', this.sfx.on); this.sfx.tick(); };
    $('bHelp').onclick = () => { $('help').classList.remove('hidden'); };
    $('bHelpClose').onclick = () => $('help').classList.add('hidden');
    $('bBack').onclick = () => this.backToLauncher();
    $('bFlip').onclick = () => { this._mirrorHint = false; this.setMirror(!this.stage.mirror); };
    $('bOcc').onclick = () => { this._occlUser = true; this._occlAuto = false; this.setOcclusion({ precise: 'shape', shape: 'off', off: 'precise' }[this.occluder.mode]); };
    $('bExplode').onclick = () => this.setExplode(1);
    $('bAssemble').onclick = () => this.reassemble();
    $('bReset').onclick = () => { this.interaction.resetView(); this.ui.toast('View reset'); };
    $('bPause').onclick = () => this.togglePause();
    $('exp').oninput = e => { this.explodeTarget = +e.target.value; fill(e.target); };
    $('cut').oninput = e => { this.cut = +e.target.value; fill(e.target); };
    fill($('exp')); fill($('cut'));
  }
  bindKeys() {
    addEventListener('keydown', e => {
      if (this.screen !== 'scene' || e.target.tagName === 'INPUT' && e.target.type !== 'range') return;
      const k = e.key.toLowerCase();
      if (k === 'e') this.explodeToggle();
      else if (k === 'r') this.reassemble();
      else if (k === ' ') { e.preventDefault(); this.togglePause(); }
      else if (k === 'h') $('bMode').click();
      else if (k === 'b') $('bBloom').click();
      else if (k === 'm') $('bSound').click();
      else if (k === 'o') $('bOcc').click();
      else if (k === 'f') $('bFlip').click();
      else if (k === 't') this.toggleRecord();
      else if (k === 'g') { this.occluder.debug = !this.occluder.debug; this.ui.toast(this.occluder.debug ? 'Ghost hand visible (debug)' : 'Ghost hand hidden'); }
      else if (k === '0') $('bReset').click();
      else if (k === 'escape') { $('help').classList.add('hidden'); this.interaction.endInspect(); }
    });
  }

  // ------------------------------------------------ tracking recorder (hand joints + timings only, never images)
  toggleRecord() {
    const tr = this.tracker;
    if (!tr.rec) { tr.rec = []; this._recT = performance.now(); this.ui.toast('● Recording hand tracking. Move naturally, press T again to save', 4000); return; }
    const data = { app: 'HoloForge', v: 2, ua: navigator.userAgent, video: [this.video.videoWidth, this.video.videoHeight], mirror: this.stage.mirror, delegate: tr.delegate, mode: tr.mode, fps: Math.round(this.fps), frames: tr.rec };
    tr.rec = null;
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    a.download = `holoforge-tracking-${Date.now()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    this.ui.toast(`Saved ${data.frames.length} tracking frames`, 3000);
  }
  // ------------------------------------------------ adaptive quality governor
  govern(dt, now) {
    const G = this._gov || (this._gov = { level: 0, acc: 0, n: 0, t: now, okSince: now, changed: now });
    G.acc += dt; G.n++;
    if (now - G.t < 1500) return;
    const fps = G.n / G.acc; G.acc = 0; G.n = 0; G.t = now;
    const caps = [1.75, 1.4, 1.1, 0.9, 0.75];
    if (fps < 42 && G.level < caps.length - 1 && now - G.changed > 2500) { G.level++; G.changed = now; }
    else if (fps > 57 && G.level > 0 && now - G.changed > 8000) { G.level--; G.changed = now; }
    this.stage.setPixelCap(caps[G.level]);
    // the skin-segmentation model is the most expensive extra: fall back to shape occlusion when struggling
    if (G.level >= 2 && this.occluder.mode === 'precise' && !this._occlUser) { this.setOcclusion('shape', true); this._occlAuto = true; }
    if (G.level === 0 && this._occlAuto) { this._occlAuto = false; this.setOcclusion('precise', true); }
    this.quality = G.level;
  }

  // ------------------------------------------------ frame loop
  loop(now) {
    requestAnimationFrame(t => this.loop(t));
    const dt = Math.min(0.05, Math.max(0.001, (now - this.last) / 1000)); this.last = now;
    this.fps += (1 / dt - this.fps) * 0.05;
    SHARED.uTime.value += dt;
    this.tracker.update(now); this.tracker.sample(dt, now);
    if (this.screen === 'scene') this.govern(dt, now);
    this.interaction.update(dt, now);
    this.occluder.update(now, this.screen === 'scene' && this.tracker.hands.length > 0);
    const st = this.stage;
    st.baseTicks.rotation.y += dt * 0.25;
    if (this.obj && this.screen === 'scene') {
      const sdt = this.paused ? 0 : dt; this.simT += sdt;
      this.obj.sim.update?.(sdt, this.simT, this.obj.sim.params, this);
      this.updateClip();
      this.ui.tick(dt);
    }
    st.anchor.visible = this.screen === 'scene';
    { const [fx, fy] = st.toScreenFromWorld(st.anchor.position); const r = st.anchor.scale.x * 1.2 / Math.max(0.05, -st.anchor.position.z) * (st.H / 2) / st.tanV; st.bgUniforms.uFocus.value.set(fx, fy, Math.min(r, st.H)); }
    if (this.screen === 'scene' || this.camState === 'on') st.render();
    this.overlay.draw(this.interaction.vis, this);
    if ((this._fpsT = (this._fpsT || 0) + dt) > 0.5) {
      this._fpsT = 0;
      $('fps').innerHTML = `${Math.round(this.fps)} fps` + (this.camState === 'on' ? `<br>track ${Math.round(this.tracker.detectFps)} Hz · ${this.tracker.latency.toFixed(1)} ms · ${this.tracker.delegate} · ${this.tracker.mode === 'worker' ? 'bg thread' : 'main thread'} · hands ${this.tracker.hands.length}` + (this.tracker.rec ? ' · ● REC' : '') + (this.quality ? `<br>quality step ${this.quality}` : '') : '')
        + (this.occluder.mode === 'precise' && this.occluder.segmenter ? `<br>occlusion ${this.occluder.maskKind} ${Math.round(this.occluder.segHz)} Hz · ${this.occluder.segMs.toFixed(1)} ms` : '');
    }
  }
  updateClip() {
    const want = this.cut > 0.002;
    if (want) {
      const a = this.stage.anchor, R = a.scale.x * 1.05;
      const z = a.position.z + R * (1 - 2 * Math.min(this.cut, 0.97));
      this.clipPlane.set(new THREE.Vector3(0, 0, -1), z); // keeps everything behind the slice (farther from camera)
      if (!SHARED.clip.length) SHARED.clip.push(this.clipPlane);
    } else if (SHARED.clip.length) SHARED.clip.length = 0;
  }
}

new App();
