import * as THREE from 'three';
import { G, MAT, S } from '../builder.js';
import { glowMaterial } from '../materials.js';
import { Hist, approach, clamp, legend } from './util.js';

// Original sci-fi design inspired by chest-mounted "arc" reactors in films. Physics is fictional.
export default {
  id: 'reactor', name: 'Arc Reactor (sci-fi concept)', category: 'Fiction lab', view: [0.15, -0.45], scale: 0.95,
  blurb: 'A fan-made miniature fusion core: ten field coils, a plasma ring and a gyro-stabilised core. Fictional physics, real fun.',
  icon: '<circle cx="32" cy="32" r="26"/><circle cx="32" cy="32" r="17"/><circle cx="32" cy="32" r="7"/><path d="M32 6v9M32 49v9M6 32h9M49 32h9M14 14l6 6M44 44l6 6M50 14l-6 6M14 50l6-6"/>',
  build(b) {
    const metal = S('#a7b0b8', 0.95, 0.28), dark = S('#2c3137', 0.85, 0.4), copper = S('#c8743c', 1, 0.3);
    b.part('Rear Casing', { info: 'Machined housing that seats the reactor and spreads its heat into the mounting plate.', specs: { Material: 'Titanium alloy', Diameter: '8 cm', Cooling: 'Passive fins' }, explode: [0, 0, -5] },
      b.mesh(G.cyl(4.1, 4.1, 1.0, 64).rotateX(Math.PI / 2), dark, [0, 0, -0.9]),
      b.mesh(G.merge(Array.from({ length: 24 }, (_, i) => { const a = i / 24 * Math.PI * 2; return G.xf(G.box(0.12, 0.9, 0.6), { p: [Math.cos(a) * 3.6, Math.sin(a) * 3.6, -1.6], r: [0, 0, a + Math.PI / 2] }); })), dark));
    b.part('Outer Housing Ring', { info: 'Structural ring that holds the coil array in perfect alignment. Ten bolts clamp it to the casing.', specs: { Bolts: '10 × M2', Material: 'Polished steel' }, explode: [0, 0, -2.6] },
      b.mesh(G.tor(3.55, 0.42, 16, 96), metal, [0, 0, -0.1]),
      b.mesh(G.merge(Array.from({ length: 10 }, (_, i) => { const a = (i + 0.5) / 10 * Math.PI * 2; return G.xf(G.cyl(0.14, 0.14, 0.2, 12).rotateX(Math.PI / 2), { p: [Math.cos(a) * 3.55, Math.sin(a) * 3.55, 0.35] }); })), MAT.steel));
    const coilGlows = [];
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * Math.PI * 2, cx = Math.cos(a) * 2.75, cy = Math.sin(a) * 2.75;
      const wraps = []; for (let k = 0; k < 9; k++) wraps.push(G.xf(G.tor(0.33, 0.045, 6, 20), { p: [0, -0.4 + k * 0.1, 0], r: [Math.PI / 2, 0, 0] }));
      const glow = b.glow(G.box(0.08, 0.9, 0.08), '#5ef2ff', 1, [0, 0, 0.36]); coilGlows.push(glow);
      const g = b.group(b.mesh(G.rbox(0.55, 1.05, 0.55, 0.08), dark), b.mesh(G.merge(wraps), copper), glow);
      g.position.set(cx, cy, 0); g.rotation.z = a - Math.PI / 2;
      b.part(`Field Coil ${i + 1}`, { info: 'Copper-wound electromagnet. All ten pulse in sequence to keep the plasma ring spinning and contained (fictional).', specs: { Windings: '9 turns visible / 900 internal', Pulse: 'Sequential, phase-locked', Wire: 'Silver-plated copper' }, explode: [Math.cos(a) * 3.2, Math.sin(a) * 3.2, 1.2] }, g);
    }
    const ring = b.glow(G.tor(2.05, 0.16, 16, 96), '#7ff6ff', 2.5);
    const ringHalo = b.glow(G.tor(2.05, 0.4, 12, 96), '#5ef2ff', 0.35);
    b.part('Plasma Containment Ring', { info: 'Glass torus holding the circulating plasma stream. Its glow is the reactor output you see.', specs: { Medium: 'Magnetised plasma (fictional)', Spin: '≈40 000 rev/s', Shell: 'Fused quartz' }, explode: [0, 0, 3.2] },
      b.mesh(G.tor(2.05, 0.25, 16, 96), MAT.glass), ring, ringHalo);
    const gy1 = b.group(b.mesh(G.tor(1.2, 0.05, 8, 64), metal)), gy2 = b.group(b.mesh(G.tor(1.05, 0.05, 8, 64), metal)), gy3 = b.group(b.mesh(G.tor(0.9, 0.05, 8, 64), copper));
    b.part('Gyro Stabiliser', { info: 'Three nested rings spinning on different axes keep the core field steady when the wearer moves.', specs: { Rings: '3, orthogonal', Bearing: 'Magnetic levitation' }, explode: [0, 0, 6.4] }, gy1, gy2, gy3);
    const core = b.glow(G.cyl(0.62, 0.62, 0.5, 6).rotateX(Math.PI / 2), '#e6ffff', 3.2);
    const coreHalo = b.glow(G.sph(0.95, 32, 16), '#5ef2ff', 0.55);
    b.part('Core Cell', { info: 'Hexagonal fuel cell at the heart of the reactor. Brightness tracks the output setting; above 100 % it flickers red.', specs: { Fuel: 'Fictional element cell', Output: '3 GJ/s (claimed)', Lifetime: 'Unknown — keep a spare' }, explode: [0, 0, 8.4] },
      b.mesh(G.cyl(0.75, 0.75, 0.6, 6).rotateX(Math.PI / 2), metal, [0, 0, -0.2]), core, coreHalo);
    b.part('Front Lens', { info: 'Sapphire cover that seals the reactor while letting its light through.', specs: { Material: 'Sapphire crystal', Coating: 'Anti-reflective' }, explode: [0, 0, 11] },
      b.mesh(G.sph(3.3, 48, 16, 0, Math.PI * 2, 0, 0.55).rotateX(Math.PI / 2), MAT.glass, [0, 0, -2.0]), b.mesh(G.tor(3.25, 0.08, 8, 96), metal, [0, 0, 1.05]));
    const conduitGlows = [];
    const conduits = [0, 1, 2, 3].map(i => { const a = i / 4 * Math.PI * 2 + Math.PI / 4; return G.tube([[Math.cos(a) * 3.9, Math.sin(a) * 3.9, -1.0], [Math.cos(a) * 4.6, Math.sin(a) * 4.6, -1.4], [Math.cos(a) * 5.4, Math.sin(a) * 5.4, -2.4]], 0.16, 24, 8); });
    b.part('Power Conduits', { info: 'Four shielded conduits carry power out to the suit systems.', specs: { Count: '4', Shielding: 'Braided superconductor' }, explode: [0, 0, -7] }, b.mesh(G.merge(conduits), S('#3a3f45', 0.6, 0.4)));

    const P = { out: 70, pulse: 3 };
    const st = { lvl: 0, temp: 22 }; const hO = new Hist();
    const red = new THREE.Color('#ff4d5e'), cy = new THREE.Color('#7ff6ff');
    return {
      params: P,
      controls: [{ key: 'out', label: 'Output', min: 0, max: 130, unit: '%' }, { key: 'pulse', label: 'Coil pulse', min: 0.5, max: 8, step: 0.1, dp: 1, unit: ' Hz' }],
      update(dt, t, P) {
        st.lvl = approach(st.lvl, P.out / 100, 0.6, dt);
        const over = Math.max(0, st.lvl - 1) * 3.3, flick = over > 0 ? (Math.random() < over * 0.3 ? 0.3 : 1) : 1;
        const c = cy.clone().lerp(red, clamp(over, 0, 1));
        core.material.setGlow((1 + st.lvl * 3) * flick, c.clone().lerp(new THREE.Color('#ffffff'), 0.5));
        coreHalo.material.setGlow((0.2 + st.lvl * 0.6) * flick, c);
        ring.material.setGlow((0.6 + st.lvl * 2.6) * (0.92 + 0.08 * Math.sin(t * 50)) * flick, c);
        ringHalo.material.setGlow(0.1 + st.lvl * 0.4, c);
        coilGlows.forEach((g, i) => { const ph = (t * P.pulse - i / 10) % 1; g.material.setGlow(st.lvl * (0.3 + 3 * Math.pow(Math.max(0, 1 - ph * 3), 2)), c); });
        gy1.rotation.x += dt * (0.5 + st.lvl * 3); gy2.rotation.y += dt * (0.7 + st.lvl * 3.5); gy3.rotation.z += dt * (0.4 + st.lvl * 4);
        st.temp = approach(st.temp, 22 + st.lvl * 38 + over * 120, 3, dt);
        hO.push(st.lvl * 100 * (1 + 0.03 * Math.sin(t * 6)) * flick, dt);
      },
      readouts: () => [
        { label: 'Output', value: `${(st.lvl * 3).toFixed(2)} GW*`, level: st.lvl > 1.05 ? 'crit' : '' },
        { label: 'Field stability', value: `${Math.round(clamp(100 - Math.max(0, st.lvl - 1) * 260, 0, 100))} %`, level: st.lvl > 1.05 ? 'crit' : '' },
        { label: 'Core temp', value: `${Math.round(st.temp)} °C` },
        { label: 'Coil sequence', value: `${P.pulse.toFixed(1)} Hz` },
        { label: 'Status', value: st.lvl > 1.05 ? 'OVERLOAD' : st.lvl < 0.02 ? 'Standby' : 'Nominal', level: st.lvl > 1.05 ? 'crit' : '' },
        { label: '* physics', value: 'fictional' },
      ],
      graph(g, w, h) { hO.draw(g, w, h, 0, 140, '#5ef2ff'); legend(g, [['Output %', '#5ef2ff']]); },
    };
  },
};
