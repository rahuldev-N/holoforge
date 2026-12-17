import * as THREE from 'three';
import { G, MAT, S } from '../builder.js';
import { Hist, approach, map, heat, clamp, legend, untintPart } from './util.js';

export default {
  id: 'gpu', name: 'Graphics Card', category: 'PC hardware', view: [0.25, -0.55], scale: 1.05,
  blurb: 'Triple-fan GPU with die, GDDR memory, VRM, vapor chamber and fin stack. Live thermals, boost clocks and fan curve.',
  icon: '<rect x="6" y="18" width="52" height="26" rx="3"/><circle cx="20" cy="31" r="8"/><circle cx="44" cy="31" r="8"/><path d="M14 44v6h20v-6M6 24H2v14h4"/>',
  build(b) {
    const L = 30, H = 11.5, orange = new THREE.Color('#ff7a1a');
    b.part('Backplate', { info: 'Machined aluminium plate on the rear of the board. It stiffens the PCB against GPU sag and pulls heat out of the memory and power stages behind the die through thermal pads.', specs: { Material: 'Anodised aluminium', Thickness: '2.5 mm', Thermal: 'Pads under VRAM + VRM' }, explode: [0, 0, -8] },
      b.mesh(G.rbox(L, H, 0.25, 0.1), MAT.darkMetal, [0, 0, -1.6]),
      b.mesh(G.merge(Array.from({ length: 12 }, (_, i) => G.xf(G.box(0.35, 4, 0.05), { p: [5 + i * 0.75, 0, 0] }))), MAT.black, [0, 0.5, -1.74]));

    const smd = []; for (let i = 0; i < 70; i++) smd.push(G.xf(G.box(0.18, 0.1, 0.08), { p: [-13 + Math.random() * 26, -4.6 + Math.random() * 9, 0], r: [0, 0, Math.random() < 0.5 ? 0 : Math.PI / 2] }));
    b.part('Printed Circuit Board', { info: 'A 14-layer board routing power and ~400 high-speed signals. Gold fingers at the bottom form the PCIe 5.0 x16 link to the motherboard (≈64 GB/s each way).', specs: { Layers: '14', Interface: 'PCIe 5.0 x16', Bandwidth: '≈64 GB/s per direction' }, explode: [0, 0, -4] },
      b.mesh(G.box(L - 1, H - 0.4, 0.16), MAT.pcbBlack, [0, 0, -1.25]),
      b.mesh(G.box(8.6, 1.0, 0.17), MAT.gold, [-4, -H / 2 - 0.25, -1.25]),
      b.mesh(G.merge(smd), MAT.solder, [0, 0, -1.13]));

    const dieGlowMat = b.glow(G.box(2.3, 2.3, 0.02), '#5ef2ff', 0.6, [-3, 0.5, -0.97]);
    b.part('GPU Die', { info: 'The graphics processor: ~76 billion transistors on a 5 nm-class process. Thousands of shader cores, RT cores and tensor cores run in parallel. Colour shows live junction temperature.', specs: { Transistors: '≈76 billion', Process: '5 nm class', Cores: '16 384 shaders', 'Die area': '≈608 mm²' }, explode: [0, 0, 1.2] },
      b.mesh(G.box(4.6, 4.6, 0.12), MAT.pcb, [-3, 0.5, -1.11]), b.mesh(G.box(2.6, 2.6, 0.09), MAT.silicon, [-3, 0.5, -1.01]), dieGlowMat);

    const vpos = [[-6.4, 2], [-6.4, -1], [0.4, 2], [0.4, -1], [-4.6, 4.1], [-1.4, 4.1], [-4.6, -3.1], [-1.4, -3.1]];
    b.part('GDDR6X Memory', { info: 'Eight 2 GB memory chips surround the die on a 384-bit bus. PAM4 signalling moves two bits per symbol to reach about 1 TB/s of bandwidth.', specs: { Capacity: '24 GB (12 × 2 GB)', Bus: '384-bit', Bandwidth: '≈1008 GB/s', Signalling: 'PAM4' }, explode: [0, 0, 1.8] },
      b.mesh(G.merge(vpos.map(([x, y]) => G.xf(G.box(1.4, 1.2, 0.1), { p: [x, y, 0] }))), MAT.chip, [0, 0, -1.11]));

    const chokes = [], fets = []; for (let i = 0; i < 9; i++) { chokes.push(G.xf(G.box(0.85, 0.85, 0.6), { p: [3.2 + i * 1.05, 2.6, 0] })); fets.push(G.xf(G.box(0.55, 0.6, 0.12), { p: [3.2 + i * 1.05, 1.2, -0.24] })); }
    b.part('VRM Power Stages', { info: 'Multi-phase voltage regulator that steps 12 V down to ~1 V for the core. Phases interleave to keep current smooth at 400+ A transients.', specs: { Phases: '20 + 4', Output: '≈1.05 V @ 400 A', Switching: '≈800 kHz' }, explode: [3, 0, 1.6] },
      b.mesh(G.merge(chokes), MAT.steel, [0, 0, -0.85]), b.mesh(G.merge(fets), MAT.chip, [0, 0, -0.85]));

    b.part('12V-2×6 Power Connector', { info: '16-pin connector (12 power pins + 4 sense pins) delivering up to 600 W from the power supply.', specs: { Rating: '600 W', Pins: '12 + 4 sense' }, explode: [2, 4.5, -2] },
      b.mesh(G.rbox(2.4, 0.9, 1.3, 0.1), MAT.black, [8, H / 2 + 0.2, -0.65]), b.glow(G.box(2.0, 0.05, 1.0), '#ffcc66', 0.6, [8, H / 2 + 0.67, -0.65]));

    const pipes = []; for (let i = 0; i < 5; i++) {
      const y = -1.6 + i * 0.8 + 0.5, dir = i % 2 ? 1 : -1, end = dir * 13.2;
      pipes.push(G.tube([[-3, y, -0.55], [-3 + dir * 4, y, -0.55], [end - dir * 1.2, y, -0.45], [end, y, 0.4], [end - dir * 0.2, y, 1.3]], 0.28, 48, 8));
    }
    const pipesMesh = b.mesh(G.merge(pipes), MAT.copper);
    const cold = b.part('Vapor Chamber + Heatpipes', { info: 'A sealed copper chamber sits on the die. Water inside boils at low pressure, the vapour carries heat into five heatpipes, condenses in the fins and wicks back. Colour shows heat load.', specs: { Material: 'Nickel-plated copper', Pipes: '5 × 8 mm', 'Heat moved': 'up to 450 W' }, explode: [0, 0, 3.5] },
      b.mesh(G.box(6.2, 6.2, 0.45), MAT.copper, [-3, 0.5, -0.73]), pipesMesh);

    const fins = []; for (let x = -14.4; x <= 14.4; x += 0.3) fins.push(G.xf(G.box(0.05, 10.4, 2.0), { p: [x, 0, 0] }));
    b.part('Aluminium Fin Stack', { info: '≈100 thin fins give the heatsink about 1.5 m² of surface. Air from the fans sweeps across them and carries the heat away.', specs: { Fins: '≈100', Pitch: '3 mm', Area: '≈1.5 m²' }, explode: [0, 0, 6.5] },
      b.mesh(G.merge(fins), S('#c9d0d6', 0.9, 0.35, { noEdges: true, hg: 0.22 }), [0, 0, 0.55]));

    const rotors = [];
    [-10, 0, 10].forEach((x, i) => {
      const rotor = b.group(b.mesh(G.blades(11, 1.35, 4.15, 1.7, 0.09, 0.55, 0.4).rotateY(-Math.PI / 2), S('#1c1f23', 0.1, 0.5, { hg: 0.5 })), b.mesh(G.cyl(1.35, 1.35, 0.55, 32).rotateX(Math.PI / 2), MAT.black));
      rotor.position.set(x, 0, 2.15); rotors.push(rotor);
      b.part(`Fan ${i + 1}`, { info: '11-blade fan with a ring-free blade tip and fluid-dynamic bearing. In zero-RPM mode it stops completely below 50 °C.', specs: { Diameter: '90 mm', Blades: '11', Bearing: 'Fluid dynamic', 'Max speed': '3200 RPM' }, explode: [(i - 1) * 2.5, 0, 10] },
        rotor, b.mesh(G.ring(4.3, 4.55, 0.5).rotateX(Math.PI / 2), MAT.plastic, [x, 0, 2.15]), b.mesh(G.merge([0, 1, 2, 3].map(k => G.xf(G.box(0.25, 3.1, 0.2), { p: [0, 1.55 + 1.3, 0], r: [0, 0, 0] }).rotateZ(k * Math.PI / 2 + 0.4))), MAT.plastic, [x, 0, 1.75]));
    });

    const rgb = b.glow(G.box(L - 3, 0.14, 0.06), '#5ef2ff', 2, [0, H / 2 + 0.25, 2.85]);
    b.part('Shroud + ARGB Light Bar', { info: 'Die-cast frame that ducts air through the fin stack and holds the fans. The addressable RGB bar shows a live temperature colour.', specs: { Material: 'Die-cast aluminium', Lighting: 'ARGB, temperature-linked' }, explode: [0, 0, 14] },
      b.mesh(G.box(L, 0.9, 1.7), MAT.darkMetal, [0, H / 2 - 0.2, 2.0]), b.mesh(G.box(L, 0.9, 1.7), MAT.darkMetal, [0, -H / 2 + 0.2, 2.0]),
      b.mesh(G.box(0.9, H - 1.8, 1.7), MAT.darkMetal, [L / 2 - 0.45, 0, 2.0]), b.mesh(G.box(0.9, H - 1.8, 1.7), MAT.darkMetal, [-L / 2 + 0.45, 0, 2.0]),
      ...[-10, 0, 10].map(x => b.mesh(G.tor(4.7, 0.16, 8, 64), MAT.alu, [x, 0, 2.75])), rgb);

    b.part('I/O Bracket', { info: 'Steel bracket with 3× DisplayPort 1.4a and 1× HDMI 2.1 outputs. Its vents let hot air leave the case.', specs: { Outputs: '3× DP 1.4a, 1× HDMI 2.1', 'Max output': '8K 60 Hz / 4K 240 Hz' }, explode: [-7, 0, -3] },
      b.mesh(G.box(0.12, 12.5, 3.0), MAT.steel, [-15.35, 0, -0.4]),
      b.mesh(G.merge([-3.6, -1.4, 0.8, 3.2].map(y => G.xf(G.box(0.2, 1.5, 0.6), { p: [0, y, 0] }))), MAT.black, [-15.45, 0, -0.9]));

    const P = { load: 65, pl: 100, fan: 0 };
    const st = { T: 34, rpm: 0, clk: 210, W: 40 }; const hT = new Hist(), hW = new Hist();
    return {
      params: P,
      controls: [
        { key: 'load', label: 'GPU load', min: 0, max: 100, unit: '%' },
        { key: 'pl', label: 'Power limit', min: 50, max: 120, unit: '%' },
        { key: 'fan', type: 'select', label: 'Fan profile', options: ['Auto', 'Silent', 'Max'] },
      ],
      update(dt, t, P, app) {
        const load = P.load / 100;
        const Wt = 38 + load * 412 * (P.pl / 100); st.W = approach(st.W, Wt, 0.4, dt);
        const tgt = P.fan === 2 ? 3300 : st.T < 50 ? 0 : map(st.T, 50, 84, 1000, 3200) * (P.fan === 1 ? 0.72 : 1);
        st.rpm = approach(st.rpm, tgt, 1.6, dt);
        const Rth = 0.115 + 0.2 * (1 - st.rpm / 3300);
        st.T = approach(st.T, 26 + st.W * Rth, 7, dt);
        const throttle = Math.max(0, st.T - 83) * 35;
        st.clk = approach(st.clk, load < 0.04 ? 210 : clamp(2235 + 285 * Math.min(1, P.pl / 100) - throttle, 900, 2520), 0.5, dt);
        const w = st.rpm / 60 * Math.PI * 2 * 0.06; rotors.forEach(r => r.rotation.z -= w * dt);
        const h = clamp((st.T - 30) / 60, 0, 1);
        dieGlowMat.material.setGlow(0.4 + h * 2.6, heat(h));
        rgb.material.setGlow(1.8, heat(h));
        untintPart(cold, h * 0.9, heat(h));
        hT.push(st.T, dt); hW.push(st.W, dt);
      },
      readouts: () => [
        { label: 'Core clock', value: `${Math.round(st.clk)} MHz` },
        { label: 'GPU temp', value: `${st.T.toFixed(1)} °C`, level: st.T > 88 ? 'crit' : st.T > 80 ? 'warn' : '' },
        { label: 'Hot spot', value: `${(st.T + 11).toFixed(0)} °C` },
        { label: 'Fan speed', value: st.rpm < 50 ? '0 RPM (idle stop)' : `${Math.round(st.rpm)} RPM` },
        { label: 'Board power', value: `${Math.round(st.W)} W` },
        { label: 'Throughput', value: `${(st.clk * 16384 * 2 / 1e6).toFixed(1)} TFLOPS` },
      ],
      graph(g, w, h) { hT.draw(g, w, h, 20, 100, '#ff9b3d'); hW.draw(g, w, h, 0, 550, '#5ef2ff'); legend(g, [['Temp °C', '#ff9b3d'], ['Power W', '#5ef2ff']]); },
    };
  },
};
