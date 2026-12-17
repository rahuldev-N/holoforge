import * as THREE from 'three';
import { G, MAT, S } from '../builder.js';
import { glowMaterial } from '../materials.js';
import { clamp, legend, M4 } from './util.js';
import { layout, FREQ, ACCENT, MOD } from './kblayout.js';

// force curves (grams vs mm travel, 0–4 mm) for the three switch families
const CURVES = [
  { name: 'Linear', act: 2.0, f: x => 35 + x * 6.5 },
  { name: 'Tactile', act: 2.0, f: x => x < 0.6 ? 35 + x * 30 : x < 1.2 ? 53 + (x - 0.6) * 25 : x < 1.8 ? 68 - (x - 1.2) * 45 : 41 + (x - 1.8) * 8 },
  { name: 'Clicky', act: 1.8, f: x => x < 1.5 ? 40 + x * 22 : x < 1.9 ? 73 - (x - 1.5) * 70 : 45 + (x - 1.9) * 7 },
];

export default {
  id: 'mechkb', name: 'Mechanical Keyboard', category: 'Peripherals', view: [0.8, -0.3], scale: 1.15,
  blurb: 'Gasket-mount 75% board with hot-swap PCB, plate, stabilisers and a full switch teardown: stem, spring, housings and contact leaf.',
  icon: '<rect x="4" y="22" width="56" height="24" rx="3"/><rect x="9" y="12" width="12" height="10" rx="2"/><path d="M15 12V6M11 30h6M21 30h6M31 30h6M41 30h6M51 30h4M14 38h36"/>',
  build(b) {
    const { keys, W, D } = layout();
    const esc = keys.find(k => k.name === 'Esc'); const rest = keys.filter(k => k !== esc);
    const capG = G.lathe([[0, 0.62], [0.36, 0.6], [0.43, 0.2], [0.46, 0], [0, 0]], 4, Math.PI / 4).rotateY(0);
    const cap = (k, y = 2.05) => M4([k.x, y, k.z], [0, 0, 0], [(k.w - 0.1) * 1.35, 1, 1.25]);
    const accentKeys = rest.filter(k => ACCENT.has(k.name)), modKeys = rest.filter(k => MOD.has(k.name) && !ACCENT.has(k.name)), alphaKeys = rest.filter(k => !ACCENT.has(k.name) && !MOD.has(k.name));
    const capsA = b.inst(capG, S('#e9e4da', 0.0, 0.6), alphaKeys.map(k => cap(k)));
    const capsM = b.inst(capG, S('#5b636e', 0.0, 0.6), modKeys.map(k => cap(k)));
    const capsX = b.inst(capG, S('#ff8a3d', 0.0, 0.55), accentKeys.map(k => cap(k)));
    b.part('PBT Keycaps', { info: 'Doubleshot PBT keycaps in a sculpted profile: each row is angled differently so fingers meet every key square on. PBT resists the shine ABS gets.', specs: { Material: 'PBT doubleshot', Profile: 'Cherry-height, sculpted', Wall: '1.5 mm' }, explode: [0, 9, 0] }, capsA, capsM, capsX);

    const housingG = G.merge([G.xf(G.box(0.78, 0.3, 0.78), { p: [0, -0.15, 0] }), G.xf(G.box(0.7, 0.28, 0.7), { p: [0, 0.14, 0] })]);
    const housings = b.inst(housingG, S('#20242a', 0.0, 0.4, { opacity: 0.9 }), rest.map(k => M4([k.x, 1.25, k.z])));
    const stemG = G.merge([G.xf(G.box(0.12, 0.3, 0.04), {}), G.xf(G.box(0.04, 0.3, 0.12), {})]);
    const stems = b.inst(stemG, S('#d83c3c', 0, 0.5), rest.map(k => M4([k.x, 1.55, k.z])));
    b.part('Switches (×' + rest.length + ')', { info: 'Hot-swappable mechanical switches. Each has its own spring and metal contact leaf, so every key behaves the same and lasts tens of millions of presses.', specs: { Type: 'MX-style, 5-pin', Travel: '4.0 mm', Actuation: '2.0 mm', Life: '80 M presses' }, explode: [0, 5.5, 0] }, housings, stems);

    const stabX = ['Space', 'Backspace', 'Enter', 'Shift', 'RShift'].map(n => keys.find(k => k.name === n));
    b.part('Stabilisers', { info: 'Plate-mount stabilisers under the long keys. A steel wire links two sliders so the key stays level wherever it is pressed.', specs: { Type: 'Screw-in, PCB mount', Wire: 'Lubed steel', Keys: '2u, 2.25u, 2.75u, 6.25u' }, explode: [0, 3.8, 1.2] },
      b.mesh(G.merge(stabX.map(k => G.merge([G.xf(G.box(0.3, 0.35, 0.5), { p: [k.x - k.w * 0.38, 0, k.z] }), G.xf(G.box(0.3, 0.35, 0.5), { p: [k.x + k.w * 0.38, 0, k.z] }), G.xf(G.cyl(0.03, 0.03, k.w * 0.76, 8).rotateZ(Math.PI / 2), { p: [k.x, -0.1, k.z + 0.3] })]))), S('#e8e8e8', 0.3, 0.4), [0, 1.2, 0]));

    b.part('Aluminium Plate', { info: 'Plate the switches clip into. It sets key spacing and adds stiffness; its flex cuts and gasket mounting give a softer, more even bottom-out.', specs: { Material: '5052 aluminium', Thickness: '1.5 mm', Mount: 'Gasket' }, explode: [0, 2.4, 0] },
      b.mesh(G.box(W + 0.3, 0.08, D + 0.3), MAT.alu, [0, 1.05, 0.1]),
      b.mesh(G.merge(Array.from({ length: 10 }, (_, i) => G.xf(G.box(0.6, 0.2, 0.22), { p: [-W / 2 + 0.8 + i * 1.6, 0, i % 2 ? -D / 2 - 0.1 : D / 2 + 0.3] }))), S('#ff5f5f', 0, 0.9), [0, 1.05, 0]));
    const socketG = G.box(0.5, 0.12, 0.35);
    b.part('Hot-swap PCB', { info: 'Four-layer PCB with a hot-swap socket under every switch, so switches pull out without soldering. A diode on each key gives true N-key rollover.', specs: { Sockets: 'Kailh hot-swap', Rollover: 'Full NKRO', Firmware: 'QMK / VIA', Polling: '1000 Hz' }, explode: [0, 0.8, 0] },
      b.mesh(G.box(W + 0.2, 0.1, D + 0.2), S('#0d0f12', 0.2, 0.5), [0, 0.68, 0.1]), b.inst(socketG, MAT.chip, keys.map(k => M4([k.x + 0.15, 0.56, k.z + 0.15]))),
      b.mesh(G.box(0.8, 0.1, 0.8), MAT.chip, [W / 2 - 2.4, 0.56, -1]));
    b.part('Sound-dampening Foam', { info: 'Poron and IXPE foam layers fill the case cavity and remove the hollow ping, giving a deeper "thock".', specs: { Layers: 'Case foam + PE switch pad', Material: 'Poron / IXPE' }, explode: [0, -1.4, 0] },
      b.mesh(G.box(W, 0.3, D), S('#efe8d8', 0, 1, { opacity: 0.55 }), [0, 0.38, 0.1]));
    b.part('USB-C Daughterboard', { info: 'A separate USB-C board on a JST cable keeps connector wear off the main PCB and can be replaced cheaply.', specs: { Connector: 'USB-C', Link: 'JST-SH 5-pin' }, explode: [2.5, 0, -3] },
      b.mesh(G.box(1.6, 0.1, 0.9), MAT.pcb, [W / 2 - 3, 0.35, -3.3]), b.mesh(G.rbox(0.8, 0.25, 0.4, 0.1), MAT.steel, [W / 2 - 3, 0.5, -3.75]));
    b.part('CNC Aluminium Case', { info: 'CNC-milled case. The weight keeps the board planted and the solid walls stop flex and rattle.', specs: { Material: '6063 aluminium', Weight: '1.8 kg', 'Typing angle': '7°' }, explode: [0, -4, 0] },
      b.mesh(G.merge([G.xf(G.box(W + 1.4, 0.35, D + 1.5), { p: [0, 0.05, 0.1] }), G.xf(G.box(W + 1.4, 1.5, 0.35), { p: [0, 0.7, -D / 2 - 0.55] }), G.xf(G.box(W + 1.4, 1.1, 0.35), { p: [0, 0.5, D / 2 + 0.75] }), G.xf(G.box(0.35, 1.5, D + 1.5), { p: [-W / 2 - 0.55, 0.7, 0.1] }), G.xf(G.box(0.35, 1.5, D + 1.5), { p: [W / 2 + 0.55, 0.7, 0.1] })]), S('#5a6b7a', 0.85, 0.35)));

    // ---- featured switch (Esc): a real, fully separable switch. Exploded, it rises and grows ×3.
    const X = esc.x, Z = esc.z;
    const escCap = b.mesh(capG, S('#ff8a3d', 0, 0.55), [X, 2.05, Z], [0, 0, 0], [1.25, 1, 1.25]);
    const escStem = b.mesh(G.merge([G.xf(G.box(0.12, 0.42, 0.04), { p: [0, 0.18, 0] }), G.xf(G.box(0.04, 0.42, 0.12), { p: [0, 0.18, 0] }), G.xf(G.box(0.36, 0.18, 0.36), { p: [0, -0.06, 0] }), G.xf(G.box(0.05, 0.35, 0.08), { p: [0.2, -0.25, 0] })]), S('#d83c3c', 0, 0.5), [X, 1.5, Z]);
    const escSpring = b.mesh(G.helix(0.15, 0.5, 9, 0.018), MAT.steel, [X, 1.15, Z]);
    const escTop = b.mesh(G.merge([G.xf(G.box(0.7, 0.05, 0.7), { p: [0, 0.13, 0] }), G.xf(G.box(0.7, 0.26, 0.05), { p: [0, 0, 0.33] }), G.xf(G.box(0.7, 0.26, 0.05), { p: [0, 0, -0.33] }), G.xf(G.box(0.05, 0.26, 0.7), { p: [0.33, 0, 0] }), G.xf(G.box(0.05, 0.26, 0.7), { p: [-0.33, 0, 0] })]), S('#9ab', 0, 0.2, { opacity: 0.45 }), [X, 1.4, Z]);
    const escBot = b.mesh(G.merge([G.xf(G.box(0.78, 0.05, 0.78), { p: [0, -0.15, 0] }), G.xf(G.box(0.78, 0.3, 0.05), { p: [0, 0, 0.37] }), G.xf(G.box(0.78, 0.3, 0.05), { p: [0, 0, -0.37] }), G.xf(G.box(0.05, 0.3, 0.78), { p: [0.37, 0, 0] }), G.xf(G.box(0.05, 0.3, 0.78), { p: [-0.37, 0, 0] }), G.xf(G.cyl(0.08, 0.08, 0.2, 12), { p: [0, -0.25, 0] })]), S('#2a2f36', 0, 0.4, { opacity: 0.8 }), [X, 1.1, Z]);
    const leafGlow = b.glow(G.box(0.03, 0.2, 0.1), '#ffcc66', 0.3, [X + 0.27, 1.08, Z]);
    const escLeaf = b.mesh(G.merge([G.xf(G.box(0.025, 0.32, 0.12), { p: [0, 0, 0] }), G.xf(G.box(0.025, 0.28, 0.1), { p: [0.07, -0.02, 0], r: [0, 0, 0.12] })]), MAT.gold, [X + 0.27, 1.12, Z]);
    const sx = 3.2;
    b.part('Featured Switch: Keycap', { info: 'The Esc keycap, sitting on the switch stem\'s cross-shaped mount.', specs: { Mount: 'MX cross' }, explode: [0, 13, -1], explodeScale: sx }, escCap);
    b.part('Featured Switch: Stem', { info: 'Moving slider. Its legs ride in the housing; a side leg (or click jacket) lifts the contact leaf away until the press reaches the actuation point.', specs: { Material: 'POM', Travel: '4.0 mm', Actuation: '2.0 mm' }, explode: [0, 10.5, -1], explodeScale: sx }, escStem);
    b.part('Featured Switch: Spring', { info: 'Stainless steel coil that sets the force curve and pushes the key back up. Longer springs give a smoother, more even feel.', specs: { Type: 'Single-stage', Force: '45 gf @ actuation', Bottom: '62 gf' }, explode: [0, 8.2, -1], explodeScale: sx }, escSpring);
    b.part('Featured Switch: Top Housing', { info: 'Transparent top shell so RGB LEDs on the PCB can shine through.', specs: { Material: 'Polycarbonate' }, explode: [0, 11.8, -1], explodeScale: sx }, escTop);
    b.part('Featured Switch: Contact Leaf', { info: 'Two gold-plated phosphor-bronze leaves. When the stem leg moves past them they touch and close the circuit: that moment is the actuation point.', specs: { Plating: 'Gold', Material: 'Phosphor bronze', Bounce: '< 5 ms' }, explode: [1.3, 7, -1], explodeScale: sx }, escLeaf, leafGlow);
    b.part('Featured Switch: Bottom Housing', { info: 'Nylon base that guides the stem and holds the contact leaf, spring and PCB pins.', specs: { Material: 'Nylon PA66', Pins: '5-pin (PCB mount)' }, explode: [0, 5.8, -1], explodeScale: sx }, escBot);

    const P = { wpm: 70, type: 0 };
    const pressI = new Float32Array(rest.length); let escP = 0, escHold = 0, nextKey = 0, nextEsc = 1.2, last = '—';
    const idx = {}; rest.forEach((k, i) => idx[k.name] = i);
    const groups = [[capsA, alphaKeys], [capsM, modKeys], [capsX, accentKeys]];
    const capIndex = new Map(); groups.forEach(([mesh, list]) => list.forEach((k, i) => capIndex.set(k, [mesh, i])));
    return {
      params: P,
      controls: [{ key: 'wpm', label: 'Typing speed', min: 0, max: 160, unit: ' WPM' }, { key: 'type', type: 'select', label: 'Switch type', options: CURVES.map(c => c.name) }],
      update(dt, t, P, app) {
        nextKey -= dt; nextEsc -= dt;
        if (P.wpm > 0 && nextKey <= 0) { const ch = FREQ[(Math.random() * FREQ.length) | 0]; const n = ch === ' ' ? 'Space' : ch; if (idx[n] !== undefined) { pressI[idx[n]] = 1; last = n; app.sfx.key(P.type); } nextKey = 60 / (P.wpm * 5) * (0.5 + Math.random()); }
        if (nextEsc <= 0) { escHold = 0.35; nextEsc = 2.2 + Math.random(); }
        escHold -= dt; escP += ((escHold > 0 ? 1 : 0) - escP) * (1 - Math.exp(-dt * (escHold > 0 ? 9 : 14)));
        const tr = (v) => v * 0.4;
        rest.forEach((k, i) => {
          pressI[i] = Math.max(0, pressI[i] - dt * 6); const d = tr(Math.min(1, pressI[i] * 1.7));
          const [mesh, j] = capIndex.get(k); mesh.setMatrixAt(j, M4([k.x, 2.05 - d, k.z], [0, 0, 0], [(k.w - 0.1) * 1.35, 1, 1.25]));
          stems.setMatrixAt(i, M4([k.x, 1.55 - d, k.z]));
        });
        groups.forEach(([m]) => m.instanceMatrix.needsUpdate = true); stems.instanceMatrix.needsUpdate = true;
        // featured switch travel: cap + stem move, spring compresses, leaf closes past actuation
        const d = tr(escP);
        escCap.position.y = escCap.userData.basePos.y - d; escStem.position.y = escStem.userData.basePos.y - d;
        escSpring.scale.y = 1 - escP * 0.55; escSpring.position.y = escSpring.userData.basePos.y - escP * 0.1;
        const travel = escP * 4, on = travel >= CURVES[P.type].act;
        leafGlow.material.setGlow(on ? 3 : 0.2, on ? '#ffcc66' : '#5ef2ff');
        this.travel = travel; this.on = on;
      },
      readouts(P) {
        const c = CURVES[P.type], x = this.travel || 0;
        return [{ label: 'Switch', value: c.name }, { label: 'Esc travel', value: `${x.toFixed(2)} mm` }, { label: 'Force now', value: `${Math.round(c.f(x))} gf` }, { label: 'Contact', value: this.on ? 'CLOSED' : 'open', level: this.on ? 'warn' : '' }, { label: 'Actuation', value: `${c.act} mm` }, { label: 'Last key', value: last }];
      },
      graph(g, w, h) {
        const c = CURVES[this.params.type], X = x => 8 + x / 4 * (w - 16), Y = f => h - 8 - (f - 20) / 70 * (h - 16);
        g.strokeStyle = '#5ef2ff'; g.lineWidth = 2.5; g.beginPath(); for (let x = 0; x <= 4; x += 0.05) x ? g.lineTo(X(x), Y(c.f(x))) : g.moveTo(X(x), Y(c.f(x))); g.stroke();
        g.strokeStyle = 'rgba(255,155,61,.6)'; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(X(c.act), 0); g.lineTo(X(c.act), h); g.stroke(); g.setLineDash([]);
        const x = this.travel || 0; g.fillStyle = '#ff9b3d'; g.beginPath(); g.arc(X(x), Y(c.f(x)), 7, 0, 7); g.fill();
        legend(g, [['Force vs travel (Esc)', '#5ef2ff']]);
      },
    };
  },
};
