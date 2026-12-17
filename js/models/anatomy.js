import * as THREE from 'three';
import { G, S } from '../builder.js';
import { pointsMaterial } from '../materials.js';
import { Hist, clamp, legend } from './util.js';

// value-noise for organic surface detail
const h3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x, y, z) => { const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz; const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz); let r = 0; for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let c = 0; c < 2; c++) r += h3(ix + a, iy + b, iz + c) * (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? w : 1 - w); return r; };
// ECG: P wave, QRS complex, T wave over one beat (phase 0..1)
const ecg = ph => { const g = (c, w, a) => a * Math.exp(-((ph - c) ** 2) / (2 * w * w)); return g(0.12, 0.025, 0.12) - g(0.245, 0.008, 0.12) + g(0.265, 0.01, 1.0) - g(0.29, 0.01, 0.25) + g(0.5, 0.05, 0.28); };

export default {
  id: 'anatomy', name: 'Human Anatomy', category: 'Biology', view: [0.12, 0.75], scale: 1.15,
  blurb: 'Torso and head: skeleton, brain, beating heart, breathing lungs and digestive organs. Live ECG, heart rate and respiration.',
  icon: '<circle cx="32" cy="10" r="6"/><path d="M32 16v6M20 24c4-3 20-3 24 0l-2 22H22z"/><path d="M28 30c-3 0-4 4-3 8M36 30c3 0 4 4 3 8"/><path d="M32 26v18"/>',
  build(b) {
    const skin = S('#f0c8a8', 0.0, 0.6, { opacity: 0.18, noEdges: true }), bone = S('#ece3d0', 0.0, 0.55), flesh = c => S(c, 0.05, 0.45);
    const torso = G.lathe([[0.01, -32], [13, -30], [15.5, -22], [14, -10], [15, 0], [17.5, 10], [17, 16], [12, 20], [5.5, 23], [5.2, 28], [0.01, 28.5]], 48).scale(1, 1, 0.62);
    b.part('Skin', { info: 'The largest organ: about 1.8 m² and 4 kg in an adult. It shields, senses and regulates heat. Shown translucent here so everything inside is visible.', specs: { Area: '≈1.8 m²', Mass: '≈4 kg', Layers: 'Epidermis, dermis, hypodermis' }, explode: [0, 0, -42] },
      b.mesh(torso, skin), b.mesh(G.sph(10, 40, 30).scale(0.82, 1.05, 0.95), skin, [0, 39, 1]));
    b.part('Skull', { info: '22 bones: 8 fused cranial bones protect the brain and 14 facial bones form the face. Sutures stay flexible in infancy so the skull can grow.', specs: { Bones: '22 (8 cranial + 14 facial)', Volume: '≈1400 cm³ cranial' }, explode: [0, 16, -4] },
      b.mesh(G.sph(9, 40, 28, 0, Math.PI * 2, 0, Math.PI * 0.62).scale(0.8, 1.0, 0.95), S('#ece3d0', 0, 0.55, { double: true, opacity: 0.85 }), [0, 40, 0]),
      b.mesh(G.merge([G.xf(G.sph(5, 24, 12, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.45).scale(1, 0.9, 1), { p: [0, 33.5, 3.5] }), G.xf(G.tor(3.2, 0.55, 8, 24, Math.PI), { p: [0, 31, 4.5], r: [Math.PI / 2, 0, Math.PI] })]), bone));
    const brainGeo = s => G.deform(G.sph(4.1, 64, 40).scale(0.88, 0.85, 1.35), v => { const n = noise(v.x * 1.4, v.y * 1.4, v.z * 1.4); v.multiplyScalar(1 + (n - 0.5) * 0.12); v.x += s * 0.2; });
    b.part('Brain', { info: 'About 86 billion neurons using ~20 W, a fifth of the body\'s energy. The folded cerebral cortex packs about 2500 cm² of surface into the skull.', specs: { Neurons: '≈86 billion', Power: '≈20 W', Mass: '≈1.4 kg', Synapses: '≈10¹⁴' }, explode: [0, 30, 8], tint: '#ff9ec8' },
      b.mesh(brainGeo(-1), flesh('#e8a3b4'), [-3.3, 42, 0.6]), b.mesh(brainGeo(1), flesh('#e8a3b4'), [3.3, 42, 0.6]), b.mesh(G.sph(3, 24, 16).scale(1.2, 0.7, 0.9), flesh('#d98aa0'), [0, 37.3, -3.6]));
    const verts = []; for (let i = 0; i < 24; i++) { const y = 29 - i * 2.35, z = -7.2 - Math.sin(i / 23 * Math.PI * 1.3) * 1.8; verts.push(G.xf(G.cyl(1.2 + i * 0.03, 1.2 + i * 0.03, 1.5, 16), { p: [0, y, z] }), G.xf(G.box(0.7, 1.2, 2.2), { p: [0, y, z - 1.8], r: [-0.3, 0, 0] }), G.xf(G.box(4, 0.6, 0.8), { p: [0, y, z - 0.7] })); }
    b.part('Spine', { info: '24 movable vertebrae (7 cervical, 12 thoracic, 5 lumbar) plus sacrum and coccyx. The S-curve absorbs shock; the canal protects the spinal cord.', specs: { Vertebrae: '33 (24 movable)', Discs: '23 intervertebral', Curve: 'Cervical/lumbar lordosis' }, explode: [0, 0, -18] }, b.mesh(G.merge(verts), bone));
    const ribs = []; for (let i = 0; i < 12; i++) { const y = 16 - i * 2.2, w = 9 + Math.sin(Math.min(1, (i + 2) / 8) * Math.PI / 2) * 5.5 - Math.max(0, i - 8) * 1.2, d = 6.8 + i * 0.15, front = i < 7 ? 1 : i < 10 ? 0.75 : 0.45;
      for (const s of [-1, 1]) { const pts = []; for (let k = 0; k <= 14; k++) { const a = Math.PI * (k / 14) * front; pts.push([s * Math.sin(a) * w, y - Math.sin(a) * 2.2 + (1 - Math.cos(a)) * -0.5, -Math.cos(a) * d - 0.5]); } ribs.push(G.tube(pts, 0.42, 28, 6)); } }
    ribs.push(G.xf(G.box(2.2, 13, 0.6), { p: [0, 9, 6.4], r: [0.12, 0, 0] }));
    b.part('Rib Cage', { info: '12 pairs of ribs. The top 7 join the sternum directly, 8–10 via cartilage, and 11–12 "float". Muscles between them lift the cage during breathing.', specs: { Ribs: '12 pairs', 'True / false / floating': '7 / 3 / 2', Sternum: 'Manubrium, body, xiphoid' }, explode: [0, 4, -28] }, b.mesh(G.merge(ribs), bone));
    const heartBeat = b.group(
      b.mesh(G.deform(G.sph(3.6, 40, 30), v => { v.y *= 1.15; if (v.y < 0) { v.x *= 1 + v.y * 0.12; v.z *= 1 + v.y * 0.12; } }), flesh('#c8323c')),
      b.mesh(G.sph(2.2, 24, 16), flesh('#b72a35'), [-1.8, 2.8, -0.6]), b.mesh(G.sph(2.0, 24, 16), flesh('#8a2c5a'), [2.0, 2.6, -0.4]));
    heartBeat.position.set(1.2, 6.5, 2.8); heartBeat.rotation.z = -0.5;
    const aorta = G.curve([[1.0, 9.2, 2.6], [0.3, 13.5, 2.0], [-2.5, 14.5, -1.0], [-2.2, 11, -5.0], [-1.0, 0, -5.4], [-0.5, -16, -4.8]]);
    const heart = b.part('Heart', { info: 'A four-chamber pump beating ~100 000 times a day. The right side sends blood through the lungs, the left side through the body. Watch it contract in time with the ECG.', specs: { Output: '≈5 L/min at rest', Beats: '≈100 000 / day', Mass: '≈300 g', Chambers: '4' }, explode: [0, 2, 16], tint: '#ff5a6a' },
      heartBeat, b.mesh(new THREE.TubeGeometry(aorta, 80, 1.0, 10), flesh('#d6404a')), b.mesh(G.tube([[2.6, 8.8, 2.4], [3.4, 11.8, 1.2], [5, 12, -1]], 0.85, 30, 8), flesh('#6e5ab0')));
    const lung = s => { const g = G.deform(G.sph(5, 40, 30), v => { v.y *= 2.0; v.x *= 1.0; v.z *= 1.2; if (v.y > 0) { v.x *= 1 - v.y / 14; v.z *= 1 - v.y / 16; } if (s * v.x < -2) v.x = -2 * s + (v.x + 2 * s) * 0.4; v.y += (noise(v.x, v.y, v.z) - 0.5) * 0.5; }); return g; };
    const bronchi = s => G.merge([G.tube([[s * 0.2, 0, 0], [s * 1.5, -1, 0], [s * 2.6, -3.5, 0.3], [s * 3.2, -7, 0.6]], 0.35, 20, 6), G.tube([[s * 1.5, -1, 0], [s * 2.8, 0.5, -0.4], [s * 3.6, 3, -0.6]], 0.28, 16, 6), G.tube([[s * 2.6, -3.5, 0.3], [s * 4.3, -4, 1.2], [s * 5, -6, 1.6]], 0.25, 16, 6)]);
    const lungL = b.group(b.mesh(lung(1), flesh('#f09aa8')), b.mesh(bronchi(-1), S('#f6d6d0', 0, 0.5), [-0.4, 5, 0]));
    const lungR = b.group(b.mesh(lung(-1), flesh('#f09aa8')), b.mesh(bronchi(1), S('#f6d6d0', 0, 0.5), [0.4, 5, 0]));
    lungL.position.set(7.2, 6.5, 0); lungR.position.set(-7.2, 6.5, 0);
    lungL.children[1].position.x = -5.2; lungR.children[1].position.x = 5.2;
    b.part('Left Lung', { info: 'Two lobes (it shares space with the heart). ~300 million alveoli give the lungs a gas-exchange surface about the size of a tennis court.', specs: { Lobes: '2', Alveoli: '≈300 million (both)', 'Surface': '≈70 m² (both)' }, explode: [12, 2, 6], tint: '#ff9ab0' }, lungL);
    b.part('Right Lung', { info: 'Three lobes, slightly larger than the left lung. Air reaches it through the right main bronchus, which is shorter and steeper.', specs: { Lobes: '3', 'Tidal volume': '≈500 mL per breath (both)' }, explode: [-12, 2, 6], tint: '#ff9ab0' }, lungR);
    b.part('Trachea', { info: 'The windpipe: C-shaped cartilage rings hold it open; it splits into the two main bronchi behind the heart.', specs: { Length: '≈11 cm', Rings: '16–20 C-shaped', Diameter: '≈2 cm' }, explode: [0, 10, 10] },
      b.mesh(G.cyl(1.0, 1.0, 12, 20, true), S('#e8d6cf', 0, 0.5, { double: true }), [0, 17.5, 0.5]), b.mesh(G.merge(Array.from({ length: 9 }, (_, i) => G.xf(G.tor(1.05, 0.18, 6, 20, Math.PI * 1.6), { p: [0, 12.5 + i * 1.2, 0.5], r: [Math.PI / 2, 0, Math.PI * 0.7] }))), bone));
    b.part('Liver', { info: 'The chemical plant: it filters ~1.5 L of blood a minute, makes bile, stores glycogen and clears toxins. It can regrow from as little as 25% of its tissue.', specs: { Mass: '≈1.5 kg', Functions: '500+', Blood: '≈1.5 L/min' }, explode: [-14, -6, 12], tint: '#c86a4a' },
      b.mesh(G.deform(G.sph(6, 40, 26), v => { v.x *= 1.75; v.y *= 0.85; v.z *= 1.05; v.y += v.x * 0.18; if (v.x > 4) v.y *= 0.6; }), flesh('#8a3a2a'), [-3.5, -3.5, 1.5]));
    b.part('Stomach', { info: 'Muscular J-shaped bag that churns food with acid (pH 1.5–3.5) and enzymes. It holds about 1 L comfortably and up to ~4 L.', specs: { Capacity: '≈1–4 L', pH: '1.5–3.5', 'Emptying': '2–4 h' }, explode: [14, -6, 12], tint: '#ffb07a' },
      b.mesh(G.tube([[6.5, 1, 0], [7.8, -1.5, 1], [7, -5, 2.5], [3.5, -7, 3], [0.5, -6, 2.5]], 2.1, 40, 14), flesh('#e5958a')));
    const coil = []; let p = new THREE.Vector3(-4, -12, 2); const rnd = (i) => Math.sin(i * 12.9898) * 0.5;
    for (let i = 0; i < 60; i++) { coil.push(p.toArray()); p = p.clone().add(new THREE.Vector3(Math.sin(i * 0.9) * 2.2 + rnd(i), -0.28 + Math.cos(i * 1.3) * 0.5, Math.cos(i * 0.7) * 0.9)); p.x = clamp(p.x, -8, 8); p.y = clamp(p.y, -24, -10); p.z = clamp(p.z, -1, 5); }
    b.part('Small Intestine', { info: 'About 6 m of folded tube where most nutrients are absorbed. Villi and microvilli raise its inner surface to ~30 m².', specs: { Length: '≈6 m', Sections: 'Duodenum, jejunum, ileum', 'Surface': '≈30 m²' }, explode: [0, -12, 16], tint: '#ffb0a0' },
      b.mesh(G.tube(coil, 0.9, 400, 8), flesh('#e8a090')));
    b.part('Large Intestine', { info: 'The colon frames the small intestine, absorbing water and hosting trillions of gut bacteria.', specs: { Length: '≈1.5 m', Microbes: '≈38 trillion' }, explode: [0, -8, 22], tint: '#d88a6a' },
      b.mesh(G.tube([[-9, -26, 2], [-10, -18, 2.5], [-9.5, -9.5, 2], [0, -8.5, 3.5], [9.5, -9.5, 2], [10, -18, 2.5], [8, -26, 2], [3, -27, 1]], 1.5, 80, 10), flesh('#c9846a')));
    const kidney = s => G.deform(G.sph(2.2, 28, 20), v => { v.y *= 1.75; v.z *= 0.75; if (s * v.x < 0) v.x *= 0.45; });
    b.part('Kidneys', { info: 'Each has about a million nephrons that filter ~180 L of blood plasma a day down to ~1.5 L of urine, balancing water, salts and pH.', specs: { Nephrons: '≈1 million each', Filtered: '≈180 L/day', 'Urine': '≈1.5 L/day' }, explode: [0, -2, -10], tint: '#b0505a' },
      b.mesh(kidney(1), flesh('#9a3a3c'), [-5.2, -8, -4.8]), b.mesh(kidney(-1), flesh('#9a3a3c'), [5.2, -9, -4.8]));
    b.part('Pelvis', { info: 'The pelvic girdle transfers upper-body weight to the legs and protects the lower organs.', specs: { Bones: 'Ilium, ischium, pubis (fused) + sacrum', Joint: 'Sacroiliac' }, explode: [0, -12, -10] },
      b.mesh(G.merge([G.xf(G.tor(8, 1.4, 10, 36, Math.PI * 1.1), { p: [0, -28, -1], r: [Math.PI / 2 - 0.5, 0, Math.PI * 0.95], s: [1.1, 1, 1] }), G.xf(G.cyl(2.2, 1, 6, 16), { p: [0, -29, -5.5], r: [0.4, 0, 0] })]), bone));

    // blood cells along the aorta
    const NB = 140, pos = new Float32Array(NB * 3), col = new Float32Array(NB * 3), al = new Float32Array(NB);
    for (let i = 0; i < NB; i++) { col[i * 3] = 1; col[i * 3 + 1] = 0.25; col[i * 3 + 2] = 0.3; al[i] = 0.9; }
    const blood = new THREE.Points(new THREE.BufferGeometry(), pointsMaterial(5));
    blood.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3)); blood.geometry.setAttribute('color', new THREE.BufferAttribute(col, 3)); blood.geometry.setAttribute('alpha', new THREE.BufferAttribute(al, 1));
    blood.frustumCulled = false; b.addFx(blood, heart.obj);
    const bt = Array.from({ length: NB }, () => Math.random()); const v = new THREE.Vector3();

    const P = { hr: 72, rr: 14 };
    const st = { ph: 0, br: 0, flow: 0 }; const hE = new Hist(300);
    return {
      params: P,
      controls: [{ key: 'hr', label: 'Heart rate', min: 40, max: 180, unit: ' BPM' }, { key: 'rr', label: 'Breathing rate', min: 6, max: 36, unit: ' /min' }],
      update(dt, t, P) {
        st.ph = (st.ph + dt * P.hr / 60) % 1; st.br = (st.br + dt * P.rr / 60) % 1;
        // atria contract around the P wave, ventricles right after the QRS
        const atr = Math.exp(-((st.ph - 0.15) ** 2) / 0.002), ven = Math.max(0, Math.sin(clamp((st.ph - 0.27) / 0.3, 0, 1) * Math.PI));
        const k = 1 - ven * 0.11 - atr * 0.03; heartBeat.scale.set(k, 1 - ven * 0.07, k);
        const br = 0.5 - 0.5 * Math.cos(st.br * Math.PI * 2);
        lungL.scale.set(1 + br * 0.07, 1 + br * 0.05, 1 + br * 0.09); lungR.scale.copy(lungL.scale);
        st.flow = Math.max(st.flow * Math.exp(-dt * 3), ven);
        // blood cells ride the aorta (authored in model space; the Points object carries the part's re-centring offset)
        for (let i = 0; i < NB; i++) { bt[i] = (bt[i] + dt * (0.04 + st.flow * 0.35) * (P.hr / 72)) % 1; aorta.getPointAt(bt[i], v); pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z; }
        blood.geometry.attributes.position.needsUpdate = true; blood.material.uniforms.uSize.value = innerHeight * 0.004;
        hE.push(ecg(st.ph), dt, 1 / 60);
      },
      readouts: (P) => [
        { label: 'Heart rate', value: `${P.hr} BPM`, level: P.hr > 150 || P.hr < 45 ? 'warn' : '' },
        { label: 'Blood pressure', value: `${Math.round(108 + (P.hr - 70) * 0.45)}/${Math.round(70 + (P.hr - 70) * 0.15)}` },
        { label: 'Cardiac output', value: `${(P.hr * 0.07).toFixed(1)} L/min` },
        { label: 'Respiration', value: `${P.rr} /min` },
        { label: 'Minute ventilation', value: `${(P.rr * 0.5).toFixed(1)} L/min` },
        { label: 'SpO₂', value: P.rr < 8 ? '93 %' : '98 %', level: P.rr < 8 ? 'warn' : '' },
      ],
      graph(g, w, h) { hE.draw(g, w, h, -0.35, 1.1, '#3dff9b', 2.5); legend(g, [['ECG lead II', '#3dff9b']]); },
    };
  },
};
