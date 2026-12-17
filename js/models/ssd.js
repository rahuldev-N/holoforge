import * as THREE from 'three';
import { G, MAT, S } from '../builder.js';
import { glowMaterial } from '../materials.js';
import { Hist, approach, clamp, legend, M4 } from './util.js';

export default {
  id: 'ssd', name: 'NVMe SSD (M.2 2280)', category: 'Storage', view: [0.55, -0.35], scale: 1.0,
  blurb: 'Controller, DRAM cache and 3D NAND stacks. Watch data packets stream between chips and the SLC cache fill up.',
  icon: '<rect x="4" y="22" width="56" height="20" rx="2"/><rect x="12" y="27" width="10" height="10"/><rect x="28" y="26" width="12" height="12"/><rect x="44" y="26" width="12" height="12"/><path d="M4 26h-2v12h2"/>',
  build(b) {
    const fingers = []; for (let i = 0; i < 29; i++) { if (i === 5) continue; fingers.push(G.xf(G.box(0.38, 0.05, 0.012), { p: [0, -1.0 + i * 0.07, 0], r: [0, 0, 0] })); }
    const conn = b.part('M.2 Edge Connector', { info: 'Gold fingers with an M-key notch. Four PCIe lanes carry data to the CPU; the notch stops the drive being inserted the wrong way.', specs: { Keying: 'M-key', Lanes: 'PCIe 4.0 ×4', Link: '≈7.9 GB/s' }, explode: [-2, 0, 0] },
      b.mesh(G.merge(fingers.map(g => G.xf(g, { r: [0, 0, 0] }))), MAT.gold, [-3.85, 0, 0.05], [0, 0, 0]));
    const pcb = b.part('PCB', { info: '22 × 80 mm board. Power for the controller and NAND is generated on board by a PMIC from the 3.3 V supply.', specs: { 'Form factor': 'M.2 2280', Supply: '3.3 V', Layers: '8' }, explode: [0, 0, -1.6] },
      b.mesh(G.box(8, 2.2, 0.08), S('#0f2a5a', 0.2, 0.5), [0, 0, 0]),
      b.mesh(G.merge([[-3.25, 0.6], [-3.25, -0.5], [-2.95, 0.1], [3.3, 0.6], [3.5, -0.6]].map(([x, y]) => G.xf(G.box(0.18, 0.12, 0.06), { p: [x, y, 0] }))), MAT.solder, [0, 0, 0.07]),
      b.mesh(G.cyl(0.18, 0.18, 0.09, 24).rotateX(Math.PI / 2), MAT.gold, [3.82, 0, 0]));
    const ctrl = b.part('Controller', { info: 'An ARM-based processor running the flash translation layer: it maps logical blocks to NAND pages, does wear levelling, garbage collection, LDPC error correction and AES-256 encryption.', specs: { Cores: '3 × ARM Cortex-R8', ECC: 'LDPC', Encryption: 'AES-256', Channels: '8' }, explode: [0, 0, 1.2] },
      b.mesh(G.box(1.25, 1.25, 0.12), MAT.chip, [-2.4, 0, 0.1]), b.mesh(G.box(0.9, 0.9, 0.02), MAT.silicon, [-2.4, 0, 0.17]));
    const dram = b.part('DRAM Cache', { info: 'LPDDR4 cache holding the mapping table, so the controller can find any block in one lookup instead of reading it from flash.', specs: { Type: 'LPDDR4', Size: '1 GB per TB', Use: 'FTL mapping table' }, explode: [0, 1.2, 1.6] },
      b.mesh(G.box(0.95, 0.75, 0.1), MAT.chip, [-1.05, 0.35, 0.09]));
    const nandParts = [0.65, 2.55].map((x, i) => {
      const dies = []; for (let k = 0; k < 8; k++) dies.push(G.xf(G.box(1.25, 1.15, 0.008), { p: [0, 0, -0.05 + k * 0.014] }));
      return b.part(`3D TLC NAND ${i + 1}`, { info: 'Each package stacks 8 dies; each die stacks 232 layers of charge-trap cells storing 3 bits per cell (TLC). Inspect it to see the die stack inside.', specs: { Capacity: '1 TB per package', Layers: '232', Bits: '3 per cell (TLC)', Interface: '2400 MT/s' }, explode: [0, 0, 2 + i * 0.7] },
        b.mesh(G.box(1.55, 1.4, 0.15), S('#1b1d20', 0.3, 0.35, { opacity: 0.35 }), [x, 0, 0.115]), b.mesh(G.merge(dies), MAT.silicon, [x, 0, 0.115]));
    });
    b.part('PMIC + Capacitors', { info: 'Power-management IC and power-loss capacitors that keep the rails stable during write bursts.', specs: { Input: '3.3 V', Rails: '0.8 / 1.2 / 1.8 / 2.5 V' }, explode: [0, -1.4, 1.0] },
      b.mesh(G.box(0.5, 0.5, 0.08), MAT.chip, [-3.25, -0.55, 0.08]), b.mesh(G.merge([0, 1, 2, 3].map(i => G.xf(G.box(0.15, 0.25, 0.12), { p: [-3.4 + i * 0.22, 0.65, 0] }))), S('#9a7b4f', 0.3, 0.5), [0, 0, 0.1]));
    b.part('Graphene Heat Label', { info: 'Thin copper-graphene label that spreads heat across the drive while carrying the model and serial number.', specs: { Thickness: '0.1 mm', Material: 'Copper + graphene' }, explode: [0, 0, 4] },
      b.mesh(G.box(6.9, 2.08, 0.015), S('#3a3d42', 0.7, 0.35), [0.35, 0, 0.21]));
    const led = b.glow(G.box(0.12, 0.08, 0.04), '#5ef2ff', 1, [3.4, 0.85, 0.07]); pcb.obj.add(led);

    // data packets: instanced glow cubes flowing between the live positions of the parts
    const N = 90, geo = new THREE.BoxGeometry(0.09, 0.09, 0.09);
    const wMat = glowMaterial('#ff9b3d', 2.4, { noClip: true }), rMat = glowMaterial('#5ef2ff', 2.4, { noClip: true });
    const wI = new THREE.InstancedMesh(geo, wMat, N), rI = new THREE.InstancedMesh(geo, rMat, N);
    [wI, rI].forEach(m => { m.frustumCulled = false; b.addFx(m); });
    const pk = Array.from({ length: N * 2 }, (_, i) => ({ t: Math.random(), w: i < N, nand: Math.random() < 0.5 ? 0 : 1, lane: (Math.random() - 0.5) * 0.5, live: false }));

    const P = { demand: 70, mix: 50 };
    const st = { rd: 0, wr: 0, cache: 0, T: 32, tbw: 12.42 }; const hR = new Hist(), hW = new Hist();
    const mtx = new THREE.Matrix4(), v = new THREE.Vector3(), a = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    return {
      params: P,
      controls: [
        { key: 'demand', label: 'I/O demand', min: 0, max: 100, unit: '%' },
        { key: 'mix', label: 'Write share', min: 0, max: 100, unit: '%' },
      ],
      update(dt, t, P) {
        const d = P.demand / 100, wf = P.mix / 100;
        const cacheFull = st.cache > 0.98;
        st.rd = approach(st.rd, d * (1 - wf) * 7000, 0.3, dt);
        st.wr = approach(st.wr, d * wf * (cacheFull ? 1550 : 6500), 0.3, dt);
        st.cache = clamp(st.cache + (st.wr / 6500) * dt * 0.06 - (1 - d * wf) * dt * 0.05, 0, 1);
        st.T = approach(st.T, 32 + (st.rd + st.wr) / 7000 * 38, 9, dt);
        st.tbw += st.wr * dt / 1e6;
        led.material.setGlow(0.5 + 2.5 * d * (0.5 + 0.5 * Math.sin(t * 40)));
        // packet paths: connector → controller → (NAND|DRAM)
        a.copy(conn.obj.position); c.copy(ctrl.obj.position);
        const rate = (st.rd + st.wr) / 7000;
        for (let i = 0; i < pk.length; i++) {
          const p = pk[i], isW = p.w, I = isW ? wI : rI, idx = isW ? i : i - N;
          const share = isW ? st.wr / 6500 : st.rd / 7000; p.live = idx / N < share * 1.1;
          if (!p.live) { I.setMatrixAt(idx, zero); continue; }
          p.t += dt * (0.5 + rate * 0.9) * (0.8 + (i % 7) * 0.05); if (p.t > 1) { p.t -= 1; p.nand = Math.random() < 0.15 ? 2 : Math.random() < 0.5 ? 0 : 1; }
          n.copy(p.nand === 2 ? dram.obj.position : nandParts[p.nand].obj.position);
          let s = isW ? p.t : 1 - p.t;               // writes flow in, reads flow out
          if (s < 0.5) v.lerpVectors(a, c, s * 2); else v.lerpVectors(c, n, (s - 0.5) * 2);
          v.y += p.lane * 0.6; v.z += 0.35 + Math.sin(s * Math.PI) * 0.4;
          mtx.makeTranslation(v.x, v.y, v.z); I.setMatrixAt(idx, mtx);
        }
        wI.instanceMatrix.needsUpdate = rI.instanceMatrix.needsUpdate = true;
        hR.push(st.rd, dt); hW.push(st.wr, dt);
      },
      readouts: () => [
        { label: 'Read', value: `${Math.round(st.rd)} MB/s` },
        { label: 'Write', value: `${Math.round(st.wr)} MB/s`, level: st.cache > 0.98 && st.wr > 100 ? 'warn' : '' },
        { label: 'SLC cache used', value: `${Math.round(st.cache * 100)} %`, level: st.cache > 0.98 ? 'warn' : '' },
        { label: 'Controller', value: `${st.T.toFixed(1)} °C`, level: st.T > 68 ? 'warn' : '' },
        { label: 'IOPS (4K)', value: `${Math.round((st.rd + st.wr) / 7000 * 1000)}K` },
        { label: 'Written', value: `${st.tbw.toFixed(3)} TB` },
      ],
      graph(g, w, h) { hR.draw(g, w, h, 0, 7500, '#5ef2ff'); hW.draw(g, w, h, 0, 7500, '#ff9b3d'); legend(g, [['Read MB/s', '#5ef2ff'], ['Write MB/s', '#ff9b3d']]); },
    };
  },
};
