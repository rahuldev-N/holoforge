import * as THREE from 'three';
import { G, MAT, S } from '../builder.js';
import { glowMaterial } from '../materials.js';
import { Hist, clamp, legend, M4 } from './util.js';
import { layout, FREQ, MOD } from './kblayout.js';

export default {
  id: 'keyboard', name: 'Membrane Keyboard', category: 'Peripherals', view: [0.75, -0.25], scale: 1.15,
  blurb: 'Keycaps, rubber domes and the three-layer membrane matrix. Watch contacts close and the matrix scan as it types.',
  icon: '<rect x="4" y="18" width="56" height="28" rx="3"/><path d="M10 25h4M18 25h4M26 25h4M34 25h4M42 25h4M50 25h4M10 32h4M18 32h4M26 32h4M34 32h4M42 32h4M50 32h4M18 39h28"/>',
  build(b) {
    const { keys, W, D } = layout();
    const capG = G.rbox(1, 0.42, 1, 0.12, 2);
    const capM = keys.map(k => M4([k.x, 1.25, k.z], [0, 0, 0], [k.w - 0.12, 1, 0.88]));
    const caps = b.inst(capG, S('#2a2e34', 0.05, 0.55, { hg: 0.6 }), capM);
    b.part('Keycaps', { info: 'Low-profile ABS keycaps with laser-etched legends. Each cap clips onto a scissor or slider guide that keeps it level while pressed.', specs: { Material: 'ABS', Keys: `${keys.length}`, Travel: '3.5 mm' }, explode: [0, 7, 0] }, caps);
    const frame = [G.xf(G.box(W + 0.8, 0.3, 0.4), { p: [0, 0, -D / 2 + 0.3 - 0.65] }), G.xf(G.box(W + 0.8, 0.3, 0.4), { p: [0, 0, D / 2 + 0.3 - 0.4] }), G.xf(G.box(0.4, 0.3, D + 0.6), { p: [-W / 2 - 0.2, 0, 0.1] }), G.xf(G.box(0.4, 0.3, D + 0.6), { p: [W / 2 + 0.2, 0, 0.1] })];
    b.part('Top Case', { info: 'Plastic top housing with the key guides moulded in. It clamps the membrane stack down onto the bottom case.', specs: { Material: 'ABS', Guides: 'Integrated slider guides' }, explode: [0, 4.6, 0] },
      b.mesh(G.merge(frame), S('#1b1e22', 0.05, 0.5), [0, 0.95, 0]), b.mesh(G.box(W + 0.8, 0.08, D + 1.05), S('#1b1e22', 0.05, 0.5, { opacity: 0.25 }), [0, 0.82, 0.1]));
    const domeG = G.sph(0.3, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    const domes = b.inst(domeG, S('#7c8a96', 0, 0.8, { opacity: 0.85 }), keys.map(k => M4([k.x, 0.62, k.z])));
    b.part('Rubber Dome Sheet', { info: 'One silicone sheet with a dome under every key. The dome collapses with a soft snap, giving the tactile feel, and its carbon centre presses the membrane.', specs: { Material: 'Silicone rubber', Force: '≈55 gf', Feel: 'Soft tactile' }, explode: [0, 2.6, 0] },
      b.mesh(G.box(W + 0.3, 0.05, D + 0.3), S('#7c8a96', 0, 0.8, { opacity: 0.4 }), [0, 0.58, 0.1]), domes);
    const rowsTop = [], colsBot = [];
    for (let r = 0; r < 6; r++) rowsTop.push(G.xf(G.box(W, 0.012, 0.05), { p: [0, 0, r + (r ? 0.25 : 0) - 2.9] }));
    for (let c = 0; c < 16; c++) colsBot.push(G.xf(G.box(0.05, 0.012, D), { p: [-W / 2 + 0.5 + c * 0.93, 0, 0] }));
    const pad = G.cyl(0.22, 0.22, 0.012, 16);
    b.part('Membrane: Top Layer', { info: 'PET film printed with silver row traces and a contact pad under every key.', specs: { Film: '75 µm PET', Traces: 'Silver ink', Function: 'Matrix rows' }, explode: [0, 1.4, 0] },
      b.mesh(G.box(W, 0.02, D), S('#cfe6f0', 0, 0.2, { opacity: 0.25 }), [0, 0.48, 0.1]), b.mesh(G.merge(rowsTop), S('#c0c6cc', 0.9, 0.3), [0, 0.5, 0]), b.inst(pad, S('#c0c6cc', 0.9, 0.3), keys.map(k => M4([k.x, 0.505, k.z]))));
    b.part('Membrane: Spacer', { info: 'Perforated insulating film that keeps the two conductive layers apart until a key presses them together through its holes.', specs: { Film: 'PET', Holes: 'One per key' }, explode: [0, 0.5, 0] },
      b.mesh(G.box(W, 0.02, D), S('#e8f3f8', 0, 0.2, { opacity: 0.18 }), [0, 0.42, 0.1]));
    b.part('Membrane: Bottom Layer', { info: 'Second film with column traces. A key press touches a row pad to a column pad and closes that intersection of the matrix.', specs: { Film: '75 µm PET', Function: 'Matrix columns' }, explode: [0, -0.6, 0] },
      b.mesh(G.box(W, 0.02, D), S('#cfe6f0', 0, 0.2, { opacity: 0.25 }), [0, 0.36, 0.1]), b.mesh(G.merge(colsBot), S('#c0c6cc', 0.9, 0.3), [0, 0.375, 0.1]), b.inst(pad, S('#c0c6cc', 0.9, 0.3), keys.map(k => M4([k.x, 0.37, k.z]))));
    const leds = ['#5ef2ff', '#3dff9b', '#ff9b3d'].map((c, i) => b.glow(G.box(0.18, 0.06, 0.12), c, 0.6, [W / 2 - 2.4 + i * 0.6, 0.5, -3.55]));
    b.part('Controller PCB', { info: 'Small board with the keyboard controller. It scans the 8 × 16 matrix 1000 times a second and reports over USB HID.', specs: { Matrix: '8 × 16', Scan: '1 kHz', Rollover: '2KRO + anti-ghost zones' }, explode: [4, -1.6, -2] },
      b.mesh(G.box(3, 0.1, 1.1), MAT.pcb, [W / 2 - 1.8, 0.4, -3.4]), b.mesh(G.box(0.6, 0.1, 0.6), MAT.chip, [W / 2 - 1.2, 0.48, -3.4]), ...leds);
    b.part('USB Cable', { info: 'Braided USB cable with strain relief. Carries 5 V power and the USB data pair.', specs: { Length: '1.8 m', Protocol: 'USB 2.0 HID' }, explode: [3, 0, -4] },
      b.mesh(G.tube([[W / 2 - 3.6, 0.4, -3.6], [W / 2 - 3.8, 0.4, -4.4], [W / 2 - 4.4, 0.45, -6], [W / 2 - 5, 0.5, -7.5]], 0.13, 32, 8), S('#111', 0.1, 0.7)));
    b.part('Bottom Case', { info: 'Base tray with fold-out feet and the screw bosses that hold the stack together.', specs: { Material: 'ABS', Feet: '2-stage, 4° / 8°' }, explode: [0, -3.5, 0] },
      b.mesh(G.rbox(W + 1, 0.5, D + 1.5, 0.15), S('#15171a', 0.05, 0.55), [0, 0.0, 0.1]),
      b.mesh(G.box(1.4, 0.15, 0.4), MAT.rubber, [-W / 2 + 1.5, -0.3, -3.3]), b.mesh(G.box(1.4, 0.15, 0.4), MAT.rubber, [W / 2 - 1.5, -0.3, -3.3]));

    // contact flashes
    const flashI = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.3, 0.3, 0.03, 16), glowMaterial('#ff9b3d', 3, { noClip: true }), keys.length);
    flashI.frustumCulled = false; b.addFx(flashI);
    const scanBar = new THREE.Mesh(new THREE.BoxGeometry(W, 0.02, 0.18), glowMaterial('#5ef2ff', 1.2, { noClip: true })); b.addFx(scanBar);

    const P = { wpm: 60, scan: 1 };
    const press = new Float32Array(keys.length); let nextKey = 0, typed = 0, last = '—';
    const hist = new Hist(); const byName = {}; keys.forEach((k, i) => byName[k.name] = i);
    const m = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
    let membraneTopPart, membraneBotPart;
    return {
      params: P,
      controls: [{ key: 'wpm', label: 'Typing speed', min: 0, max: 140, unit: ' WPM' }, { key: 'scan', type: 'select', label: 'Show matrix scan', options: ['Off', 'On'] }],
      update(dt, t, P, app) {
        const parts = app.obj.parts; membraneTopPart = membraneTopPart || parts.find(p => p.name === 'Membrane: Top Layer');
        nextKey -= dt;
        if (P.wpm > 0 && nextKey <= 0) {
          let ch = FREQ[(Math.random() * FREQ.length) | 0]; const name = ch === ' ' ? 'Space' : ch;
          const i = byName[name]; if (i !== undefined) { press[i] = 1; typed++; last = name; app.sfx.key(0); }
          nextKey = 60 / (P.wpm * 5) * (0.5 + Math.random());
        }
        for (let i = 0; i < keys.length; i++) {
          const k = keys[i]; press[i] = Math.max(0, press[i] - dt * 7); const d = Math.min(1, press[i] * 1.6);
          caps.setMatrixAt(i, M4([k.x, 1.25 - d * 0.3, k.z], [0, 0, 0], [k.w - 0.12, 1, 0.88]));
          domes.setMatrixAt(i, M4([k.x, 0.62, k.z], [0, 0, 0], [1, 1 - d * 0.75, 1]));
          if (d > 0.55) { m.makeTranslation(membraneTopPart.obj.position.x * 0 + k.x, 0.45, k.z + 0.1); flashI.setMatrixAt(i, m); } else flashI.setMatrixAt(i, zero);
        }
        caps.instanceMatrix.needsUpdate = domes.instanceMatrix.needsUpdate = flashI.instanceMatrix.needsUpdate = true;
        // flashes ride with the membrane stack when it is exploded
        flashI.position.copy(membraneTopPart.obj.position).sub(membraneTopPart.home.p);
        scanBar.visible = P.scan === 1; const row = Math.floor((t * 60) % 6);
        scanBar.position.set(0, 0.52, row + (row ? 0.25 : 0) - 2.9 + 0.1).add(flashI.position);
        hist.push(press.reduce((a, b) => a + (b > 0.5 ? 1 : 0), 0), dt);
      },
      readouts: (P) => [
        { label: 'Typing', value: `${P.wpm} WPM` }, { label: 'Last key', value: last },
        { label: 'Keys pressed', value: `${typed}` }, { label: 'Scan rate', value: '1000 Hz' },
        { label: 'Matrix', value: '8 × 16' }, { label: 'Rollover', value: '2KRO (ghosting)', level: 'warn' },
      ],
      graph(g, w, h) { hist.draw(g, w, h, 0, 3, '#ff9b3d'); legend(g, [['Contacts closed', '#ff9b3d']]); },
    };
  },
};
