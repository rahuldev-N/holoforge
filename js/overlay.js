// HoloForge — 2D holographic overlay: hand skeletons, pinch reticles, gesture meters
const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];
const TIPS = [4, 8, 12, 16, 20];
const CY = '94,242,255', HOT = '255,155,61';

export class Overlay {
  constructor(canvas) { this.c = canvas; this.g = canvas.getContext('2d'); this.resize(); addEventListener('resize', () => this.resize()); }
  resize() { const pr = Math.min(devicePixelRatio, 2); this.pr = pr; this.c.width = innerWidth * pr; this.c.height = innerHeight * pr; }
  draw(vis, app) {
    const g = this.g; g.setTransform(this.pr, 0, 0, this.pr, 0, 0); g.clearRect(0, 0, innerWidth, innerHeight);
    if (!app.settings.showHands) return;
    // edge warning: the hand is about to leave the camera's view (tracking drops there)
    if (vis.edge && app.screen === 'scene') {
      const W = innerWidth, H = innerHeight, a = Math.min(1, (0.075 - vis.edge.edge) / 0.05), side = vis.edge.side, t = performance.now() / 300;
      const grd = side === 'left' ? g.createLinearGradient(0, 0, 90, 0) : side === 'right' ? g.createLinearGradient(W, 0, W - 90, 0) : side === 'top' ? g.createLinearGradient(0, 0, 0, 90) : g.createLinearGradient(0, H, 0, H - 90);
      grd.addColorStop(0, `rgba(${HOT},${0.55 * a * (0.8 + 0.2 * Math.sin(t))})`); grd.addColorStop(1, `rgba(${HOT},0)`);
      g.fillStyle = grd; g.fillRect(0, 0, W, H);
      const msg = 'Move your hand toward the center', tw = 270;
      const [mx, my] = side === 'left' ? [24, H / 2] : side === 'right' ? [W - 24 - tw, H / 2] : side === 'top' ? [W / 2 - tw / 2, 110] : [W / 2 - tw / 2, H - 140];
      g.globalAlpha = a; this.tag(mx, my, msg, HOT); g.globalAlpha = 1;
    }
    g.lineCap = 'round'; g.lineJoin = 'round';
    const ghost = app.occluder && app.occluder.mode !== 'off' && app.camState === 'on' ? 0.4 : 1;
    for (const { p, s, hover } of vis.hands) {
      const pts = p.pts, active = s.mode === 'grab' || s.mode === 'rotate' || s.mode === 'dual' || s.mode === 'inspectRot' || s.mode.startsWith('ui');
      const col = active ? HOT : CY;
      // glow pass + core pass
      for (const [w, a] of [[9, 0.10], [2.2, 0.75]]) {
        g.strokeStyle = `rgba(${col},${a * ghost})`; g.lineWidth = w; g.beginPath();
        for (const [i, j] of BONES) { g.moveTo(pts[i][0], pts[i][1]); g.lineTo(pts[j][0], pts[j][1]); }
        g.stroke();
      }
      for (let i = 0; i < 21; i++) {
        const tip = TIPS.includes(i); g.fillStyle = `rgba(${col},${(tip ? 0.95 : 0.6) * ghost})`;
        g.beginPath(); g.arc(pts[i][0], pts[i][1], tip ? 4 : 2.4, 0, 7); g.fill();
      }
      // reticle: closes as the pinch closes
      const r = 26 - 17 * p.pinchP, x = p.cx, y = p.cy;
      g.strokeStyle = `rgba(${p.pinch || p.mid ? HOT : CY},0.95)`; g.lineWidth = 2;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
      g.lineWidth = 1; g.strokeStyle = `rgba(${CY},0.35)`;
      for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + performance.now() / 900; g.beginPath(); g.arc(x, y, r + 7, a, a + 0.6); g.stroke(); }
      if (p.pinch || p.mid) { g.fillStyle = `rgba(${HOT},0.9)`; g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fill(); }
      // label
      const label = s.mode === 'grab' ? `◆ ${s.part?.name}` : s.mode === 'rotate' ? 'Rotate' : s.mode === 'dual' ? 'Scale · Turn · Move' : s.mode === 'inspectRot' ? 'Turn part' : hover ? hover.name : p.mid ? 'Inspect' : '';
      if (label) this.tag(x + r + 12, y - r - 4, label, active ? HOT : CY);
    }
    for (const c of vis.charges) {
      g.lineWidth = 4; g.strokeStyle = `rgba(${CY},0.2)`; g.beginPath(); g.arc(c.x, c.y, 22, 0, 7); g.stroke();
      g.strokeStyle = `rgba(${HOT},1)`; g.beginPath(); g.arc(c.x, c.y, 22, -Math.PI / 2, -Math.PI / 2 + c.p * Math.PI * 2); g.stroke();
      this.tag(c.x - 40, c.y - 36, c.label, HOT);
    }
    if (vis.palms) this.beam(vis.palms[0], vis.palms[1], `Disassemble ${Math.round(vis.palms[2] * 100)}%`);
    if (vis.dual) this.beam(vis.dual[0], vis.dual[1], `× ${vis.dual[2].toFixed(2)}`);
  }
  beam(a, b, text) {
    const g = this.g; const grd = g.createLinearGradient(a[0], a[1], b[0], b[1]);
    grd.addColorStop(0, `rgba(${HOT},0.9)`); grd.addColorStop(0.5, `rgba(${CY},0.9)`); grd.addColorStop(1, `rgba(${HOT},0.9)`);
    g.setLineDash([6, 8]); g.lineDashOffset = -performance.now() / 30; g.strokeStyle = grd; g.lineWidth = 2;
    g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); g.setLineDash([]);
    this.tag((a[0] + b[0]) / 2 - 50, (a[1] + b[1]) / 2 - 28, text, CY);
  }
  tag(x, y, text, col) {
    const g = this.g; g.font = '600 14px "Chakra Petch", system-ui, sans-serif';
    const w = g.measureText(text).width + 18; x = Math.min(Math.max(8, x), innerWidth - w - 8); y = Math.max(8, y);
    g.fillStyle = 'rgba(4,18,24,0.78)'; g.strokeStyle = `rgba(${col},0.8)`; g.lineWidth = 1;
    g.beginPath(); g.roundRect(x, y, w, 26, 6); g.fill(); g.stroke();
    g.fillStyle = '#fff'; g.fillText(text, x + 9, y + 18);
  }
}
