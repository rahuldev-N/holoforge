// HoloForge — HUD: launcher, simulation panel, part info, toasts
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class UI {
  constructor(app) {
    this.app = app; this.roT = 0; this.shown = null; this.flashT = 0;
    this.gctx = $('graph').getContext('2d');
  }
  buildLauncher(models, onPick, x = {}) {
    const recents = x.recents || [];
    const kb = b => b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB';
    $('grid').innerHTML = `
      <button class="card import" id="importCard">
        <svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 40V8M20 20l12-12 12 12"/><path d="M8 38v14a4 4 0 0 0 4 4h40a4 4 0 0 0 4-4V38"/></svg>
        <span class="cat">Your own model</span>
        <h3>Import a 3D model</h3>
        <p>Drop a .glb or .gltf file anywhere, or click to choose one. Parts, explode paths and animations are set up automatically.</p>
      </button>` + recents.map((r, i) => `
      <div class="rc">
        <button class="card" data-r="${i}" data-pinch>
          <svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 6l22 12v28L32 58 10 46V18z"/><path d="M10 18l22 12 22-12M32 30v28"/></svg>
          <span class="cat">Recent import · ${kb(r.size)}</span>
          <h3>${esc(r.name.replace(/\.(glb|gltf)$/i, ''))}</h3>
          <p>Stored in this browser only. Opens instantly.</p>
        </button>
        <button class="rm" data-rm="${i}" aria-label="Remove ${esc(r.name)}">×</button>
      </div>`).join('') + models.map((m, i) => `
      <button class="card" data-i="${i}" data-pinch>
        <svg viewBox="0 0 64 64" aria-hidden="true">${m.icon}</svg>
        <span class="cat">${esc(m.category)}</span>
        <h3>${esc(m.name)}</h3>
        <p>${esc(m.blurb)}</p>
      </button>`).join('');
    $('grid').querySelectorAll('.card[data-i]').forEach(c => c.addEventListener('click', () => onPick(models[+c.dataset.i])));
    $('grid').querySelectorAll('.card[data-r]').forEach(c => c.addEventListener('click', () => x.onRecent?.(recents[+c.dataset.r])));
    $('grid').querySelectorAll('.rm').forEach(c => c.addEventListener('click', () => x.onDeleteRecent?.(recents[+c.dataset.rm])));
    $('importCard').addEventListener('click', () => x.onImport?.());
  }
  show(screen) {
    for (const id of ['launcher', 'loader', 'help']) $(id).classList.toggle('hidden', id !== screen && !(screen === 'scene+help' && id === 'help'));
    $('hud').classList.toggle('hidden', !(screen === 'scene' || screen === 'scene+help'));
  }
  loading(text, p) { $('loadText').textContent = text; $('loadBar').style.width = Math.round(p * 100) + '%'; }
  toast(msg, ms = 1600) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(this._tt); this._tt = setTimeout(() => t.classList.remove('show'), ms); }
  status(text, cls) { const s = $('status'); s.className = 'status ' + (cls || ''); s.querySelector('span').textContent = text; }

  // ------------------------------------------------ simulation panel
  buildSim(obj) {
    const sim = obj.sim, box = $('simControls'); $('objName').textContent = obj.def.name;
    box.innerHTML = (sim.controls || []).map(c => {
      if (c.type === 'select') return `<div class="ctl"><div class="row"><span>${esc(c.label)}</span></div><div class="sel">${c.options.map((o, i) => `<button class="btn ${i === sim.params[c.key] ? 'on' : ''}" data-k="${c.key}" data-v="${i}" data-pinch>${esc(o)}</button>`).join('')}</div></div>`;
      if (c.type === 'button') return `<div class="ctl"><button class="btn big" style="width:100%" data-act="${c.key}" data-pinch>${esc(c.label)}</button></div>`;
      return `<div class="ctl"><div class="row"><span>${esc(c.label)}</span><b id="cv_${c.key}"></b></div><input type="range" data-k="${c.key}" min="${c.min}" max="${c.max}" step="${c.step || 1}" value="${sim.params[c.key]}"></div>`;
    }).join('');
    box.querySelectorAll('input[type=range]').forEach(inp => {
      const c = sim.controls.find(c => c.key === inp.dataset.k);
      const upd = () => { sim.params[c.key] = +inp.value; $('cv_' + c.key).textContent = (c.fmt ? c.fmt(+inp.value) : (+inp.value).toFixed(c.dp ?? 0) + (c.unit || '')); fill(inp); };
      inp.addEventListener('input', upd); upd();
    });
    box.querySelectorAll('.sel .btn').forEach(b => b.addEventListener('click', () => {
      sim.params[b.dataset.k] = +b.dataset.v; b.parentElement.querySelectorAll('.btn').forEach(x => x.classList.toggle('on', x === b));
    }));
    box.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => {
      const c = sim.controls.find(c => c.key === b.dataset.act); c.onClick?.(sim.params, this.app); this.syncButtons();
    }));
    this.syncButtons();
    $('graph').classList.toggle('hidden', !sim.graph);
    $('readouts').innerHTML = ''; this.roT = 0;
  }
  syncButtons() {
    const sim = this.app.obj?.sim; if (!sim) return;
    $('simControls').querySelectorAll('[data-act]').forEach(b => { const c = sim.controls.find(c => c.key === b.dataset.act); if (c.labelFn) b.textContent = c.labelFn(sim.params); });
  }
  tick(dt) {
    const obj = this.app.obj; if (!obj) return;
    const sim = obj.sim;
    if (sim.graph) {
      const cv = $('graph'), g = this.gctx, w = cv.width, h = cv.height;
      g.clearRect(0, 0, w, h);
      g.strokeStyle = 'rgba(94,242,255,0.08)'; g.lineWidth = 1;
      for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(0, h * i / 4); g.lineTo(w, h * i / 4); g.stroke(); }
      sim.graph(g, w, h);
    }
    this.roT -= dt; if (this.roT > 0) return; this.roT = 0.2;
    const ro = sim.readouts ? sim.readouts(sim.params) : [];
    $('readouts').innerHTML = ro.map(r => `<div class="ro ${r.level || ''}"><span>${esc(r.label)}</span><b>${esc(r.value)}</b></div>`).join('');
    this.syncButtons();
    // info panel follows hover when nothing is pinned
    const inter = this.app.interaction;
    if (!inter.inspected) {
      const held = obj.parts.find(p => p.mode === 'held'), hov = [...inter.hover.values()].find(Boolean);
      const p = held || hov;
      if (p) this.showPart(p, held ? 'Holding' : p.mode === 'free' ? 'Detached' : 'Hover', false);
      else if (performance.now() - this.flashT > 2500) this.showPart(null);
    }
  }
  flashPart(p, state) { this.showPart(p, state, false); this.flashT = performance.now(); }
  showPart(p, state = '', pinned) {
    const panel = $('infoPanel');
    if (!p) { panel.classList.add('hidden'); this.shown = null; return; }
    panel.classList.remove('hidden');
    $('infoState').textContent = state; $('infoState').className = 'pill ' + (state === 'Holding' || state === 'Inspecting' ? 'held' : '');
    if (this.shown === p) return; this.shown = p;
    const obj = this.app.obj;
    $('infoKicker').textContent = `${obj.def.name} · part ${obj.parts.indexOf(p) + 1}/${obj.parts.length}`;
    $('infoName').textContent = p.name; $('infoText').textContent = p.info;
    $('infoSpecs').innerHTML = Object.entries(p.specs || {}).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
  }
}
export function fill(inp) { const t = (inp.value - inp.min) / (inp.max - inp.min) * 100; inp.style.setProperty('--p', t + '%'); }
