// shared helpers for model simulations
import * as THREE from 'three';
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const map = (v, a, b, c, d) => c + (d - c) * clamp((v - a) / (b - a), 0, 1);
export const approach = (cur, target, tau, dt) => cur + (target - cur) * (1 - Math.exp(-dt / Math.max(1e-4, tau)));
export const heat = t => { // 0..1 → deep blue → cyan → orange → white-hot
  const c = new THREE.Color();
  if (t < 0.33) c.lerpColors(new THREE.Color('#1d4dff'), new THREE.Color('#5ef2ff'), t / 0.33);
  else if (t < 0.7) c.lerpColors(new THREE.Color('#5ef2ff'), new THREE.Color('#ff7a1a'), (t - 0.33) / 0.37);
  else c.lerpColors(new THREE.Color('#ff7a1a'), new THREE.Color('#fff1d6'), (t - 0.7) / 0.3);
  return c;
};
export const M4 = (p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) => new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...(typeof s === 'number' ? [s, s, s] : s)));

export class Hist {
  constructor(n = 220) { this.a = new Float32Array(n); this.n = n; this.i = 0; this.acc = 0; }
  push(v, dt, every = 1 / 30) { this.acc += dt; if (this.acc < every) return; this.acc = 0; this.a[this.i % this.n] = v; this.i++; }
  draw(g, w, h, min, max, color, width = 2.2) {
    const n = Math.min(this.i, this.n); if (n < 2) return;
    g.strokeStyle = color; g.lineWidth = width; g.beginPath();
    for (let k = 0; k < n; k++) {
      const v = this.a[(this.i - n + k) % this.n]; const x = (k / (this.n - 1)) * w, y = h - 6 - clamp((v - min) / (max - min), 0, 1) * (h - 12);
      k ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.stroke();
  }
}
export const legend = (g, items) => { g.font = '600 20px "Chakra Petch",sans-serif'; let x = 10; for (const [t, c] of items) { g.fillStyle = c; g.fillText(t, x, 24); x += g.measureText(t).width + 18; } };
// set holo tint of every mesh in a part (after prepareModel created materials)
export const tintPart = (part, color) => { for (const m of part.meshes) { const u = m.userData.holo?.uniforms; if (!u) continue; u._base = u._base || u.uColor.value.clone(); u.uColor.value.copy(u._base).lerp(color, 0.85); } };
export const untintPart = (part, t, color) => { for (const m of part.meshes) { const u = m.userData.holo?.uniforms; if (!u) continue; u._base = u._base || u.uColor.value.clone(); u.uColor.value.copy(u._base).lerp(color, t); } };
