import * as THREE from 'three';
import { G, MAT, S } from '../builder.js';
import { plumeMaterial, pointsMaterial } from '../materials.js';
import { Hist, approach, clamp, legend, heat, map } from './util.js';

export default {
  id: 'jet', name: 'Turbofan Jet Engine', category: 'Aerospace', view: [0.3, -0.75], scale: 1.1,
  blurb: 'High-bypass turbofan: fan, compressors, annular combustor and turbines on two spools. Real spool lag, EGT and live airflow.',
  icon: '<path d="M6 20h40l12 8v8l-12 8H6z"/><path d="M12 20v24M18 24v16M24 26v12M30 26v12M36 24v16"/><circle cx="9" cy="32" r="4"/>',
  build(b) {
    const ti = S('#b8c0c8', 0.95, 0.28, { hg: 0.14, edgeAngle: 50 }), hot = S('#9a7f6a', 0.9, 0.35, { hg: 0.16, edgeAngle: 50 }), case_ = S('#d9dee3', 0.7, 0.35, { double: true });
    // cowl halves (clamshell). lathe around X: points [radius, x]
    const cowlPts = [[1.02, -1.85], [1.1, -1.7], [1.12, -1.3], [1.1, -0.2], [1.02, 0.55], [0.98, 0.7]];
    const inner = cowlPts.map(([r, x]) => [r - 0.07, x]).reverse();
    const shell = (ps) => G.latheX([...cowlPts, ...inner, cowlPts[0]], 64, ps, Math.PI);
    b.part('Fan Cowl (upper)', { info: 'Composite nacelle half. Its inlet lip is shaped to feed the fan smooth, even air at every angle of attack; it hinges open for maintenance.', specs: { Material: 'Carbon-fibre composite', Inlet: 'Acoustic-lined', Opens: 'Hinged clamshell' }, explode: [0, 2.4, 0] }, b.mesh(shell(0), case_));
    b.part('Fan Cowl (lower)', { info: 'Lower nacelle half. Acoustic liners inside absorb fan noise.', specs: { Material: 'Carbon-fibre composite', Liner: 'Honeycomb acoustic' }, explode: [0, -2.4, 0] }, b.mesh(shell(Math.PI), case_));
    const fan = b.group(b.mesh(G.blades(22, 0.28, 0.98, 0.42, 0.035, 0.95, 0.18), S('#c9ced4', 0.95, 0.25, { hg: 0.45 })));
    fan.position.x = -1.38;
    b.part('Spinner', { info: 'Nose cone that guides air smoothly into the fan root and sheds ice. The spiral marking lets ground crew see the fan is turning.', specs: { Shape: 'Conical', 'Anti-ice': 'Shape-shedding' }, explode: [-3.4, 0, 0] },
      b.mesh(G.latheX([[0, -1.85], [0.12, -1.75], [0.24, -1.55], [0.29, -1.38]], 40), S('#e8ecf0', 0.8, 0.3)));
    const fanPart = b.part('Fan (N1)', { info: 'Wide-chord titanium fan. It moves ten times more air around the core (bypass) than through it and makes about 80 % of the thrust, at a far lower exhaust speed: that is why turbofans are efficient and quieter.', specs: { Blades: '22 wide-chord', Diameter: '≈2 m', 'Bypass ratio': '10 : 1', 'Tip speed': '≈Mach 1.4' }, explode: [-2.6, 0, 0] }, fan, b.mesh(G.cyl(0.29, 0.29, 0.2, 32).rotateZ(Math.PI / 2), ti, [-1.38, 0, 0]));
    const lpc = b.group(...[0, 1, 2].map(i => b.mesh(G.blades(36, 0.3, 0.55 - i * 0.03, 0.1, 0.02, 0.6), ti, [-1.05 + i * 0.13, 0, 0])));
    b.part('Low-Pressure Compressor', { info: 'Three-stage booster on the fan shaft. It lifts core-air pressure before the high-pressure compressor.', specs: { Stages: '3', 'Pressure ratio': '≈2 : 1', Spool: 'N1 (with fan)' }, explode: [-1.6, 0, 0] }, lpc,
      b.mesh(G.latheX([[0.58, -1.12], [0.6, -0.7], [0.52, -0.55]], 48, 0, Math.PI * 2), S('#aeb6be', 0.8, 0.3, { opacity: 0.35, double: true })));
    const hpc = b.group(...Array.from({ length: 9 }, (_, i) => b.mesh(G.blades(40 + i * 4, 0.26, 0.5 - i * 0.022, 0.07, 0.015, 0.55), ti, [-0.5 + i * 0.1, 0, 0])));
    const hpcStators = b.mesh(G.merge(Array.from({ length: 9 }, (_, i) => G.xf(G.blades(44 + i * 4, 0.27, 0.5 - i * 0.022, 0.05, 0.012, -0.5), { p: [-0.45 + i * 0.1, 0, 0] }))), S('#8e969e', 0.9, 0.35, { hg: 0.1, edgeAngle: 50, noEdges: true }));
    b.part('High-Pressure Compressor', { info: 'Nine stages of ever-smaller blades squeeze air ~25× before combustion. Stator vanes between rotors turn the flow back into the next stage.', specs: { Stages: '9 rotor + 9 stator', 'Pressure ratio': '≈25 : 1 (overall ≈45)', Spool: 'N2', Speed: '≈15 000 RPM' }, explode: [-0.6, 0, 0] }, hpc, hpcStators);
    const flame = b.glow(G.latheX([[0.3, 0.42], [0.42, 0.5], [0.44, 0.7], [0.34, 0.82]], 48), '#ff7a1a', 0.2, [0, 0, 0], [0, 0, 0], { double: true });
    const nozzleRing = []; for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; nozzleRing.push(G.xf(G.cyl(0.02, 0.02, 0.12, 8).rotateZ(Math.PI / 2), { p: [0.4, Math.cos(a) * 0.38, Math.sin(a) * 0.38] })); }
    const comb = b.part('Combustion Chamber', { info: 'Annular combustor with 18 fuel nozzles. Fuel burns at ~2000 °C, while cooling air films keep the liner hundreds of degrees cooler. Lean-burn staging cuts NOx.', specs: { Type: 'Annular, lean-burn', Nozzles: '18', 'Flame temp': '≈2000 °C', Fuel: 'Jet-A' }, explode: [0.4, 1.4, 0] },
      b.mesh(G.latheX([[0.26, 0.38], [0.48, 0.38], [0.5, 0.6], [0.47, 0.85], [0.28, 0.85], [0.26, 0.38]], 48), S('#a99484', 0.85, 0.4, { opacity: 0.55, double: true })), flame, b.mesh(G.merge(nozzleRing), MAT.steel));
    const hpt = b.group(...[0, 1].map(i => b.mesh(G.blades(44, 0.3, 0.46, 0.08, 0.025, -0.75), hot, [0.92 + i * 0.12, 0, 0])));
    b.part('High-Pressure Turbine', { info: 'Single-crystal nickel blades sit in gas hotter than their own melting point. Internal cooling channels and a ceramic coating keep them alive. They drive the HP compressor.', specs: { Stages: '2', Material: 'Single-crystal Ni superalloy', 'Gas temp': '≈1500 °C', Spool: 'N2' }, explode: [1.2, 0, 0] }, hpt);
    const lpt = b.group(...Array.from({ length: 5 }, (_, i) => b.mesh(G.blades(56, 0.3, 0.5 + i * 0.03, 0.08, 0.02, -0.7), hot, [1.18 + i * 0.11, 0, 0])));
    b.part('Low-Pressure Turbine', { info: 'Five stages that extract energy from the remaining hot gas to turn the fan through the long inner shaft.', specs: { Stages: '5', Spool: 'N1', 'Drives': 'Fan + booster' }, explode: [2.2, 0, 0] }, lpt);
    const n1Shaft = b.mesh(G.cyl(0.06, 0.06, 3.3, 16).rotateZ(Math.PI / 2), MAT.steel, [0.0, 0, 0]);
    const n2Shaft = b.mesh(G.cyl(0.12, 0.12, 1.65, 24, true).rotateZ(Math.PI / 2), S('#7a8088', 0.9, 0.35, { double: true }), [0.25, 0, 0]);
    b.part('Shafts (N1 / N2)', { info: 'Two concentric shafts on separate spools: the slow N1 shaft links the LP turbine to the fan; the hollow, faster N2 shaft links the HP turbine to the HP compressor.', specs: { N1: '≈5 000 RPM', N2: '≈15 000 RPM', Bearings: '5 (ball + roller)' }, explode: [0, -0.2, 2.2] }, n1Shaft, n2Shaft);
    b.part('Core Casing', { info: 'Engine casing around the core. Bleed valves, igniters and the gearbox drive are mounted on it.', specs: { Material: 'Titanium + nickel alloys', Function: 'Core containment + accessories' }, explode: [0, -1.6, -1.6] },
      b.mesh(G.latheX([[0.62, -0.7], [0.6, -0.5], [0.52, 0.3], [0.54, 0.9], [0.64, 1.7], [0.6, 1.8]], 64, 0, Math.PI), S('#c3c9cf', 0.8, 0.35, { opacity: 0.4, double: true })));
    const ex = b.part('Exhaust Nozzle + Plug', { info: 'The core nozzle accelerates hot gas out around the centre plug. Chevrons on the trailing edge mix the jet gradually and cut noise.', specs: { Type: 'Separate-flow, chevron', Plug: 'Conical' }, explode: [3.4, 0, 0] },
      b.mesh(G.latheX([[0.66, 1.75], [0.6, 2.05], [0.5, 2.35]], 48), S('#a9a39b', 0.85, 0.35, { double: true })), b.mesh(G.latheX([[0.28, 1.7], [0.26, 2.0], [0.15, 2.45], [0.0, 2.7]], 40), hot));
    const exGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.75, 1, 40, 1, true).translate(0, -0.5, 0), plumeMaterial('#ffd0a0', '#ff6a2a', { diamonds: 0 }));
    exGlow.rotation.z = Math.PI / 2; exGlow.position.x = 2.35; exGlow.scale.set(1, 0.01, 1); b.addFx(exGlow, ex.obj);

    // airflow particles: bypass (cool) + core (heats up after the combustor)
    const N = 900, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), alpha = new Float32Array(N);
    const pts = new THREE.Points(new THREE.BufferGeometry(), pointsMaterial(5));
    pts.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3)); pts.geometry.setAttribute('color', new THREE.BufferAttribute(col, 3)); pts.geometry.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
    pts.frustumCulled = false; b.addFx(pts);
    const P_ = Array.from({ length: N }, (_, i) => ({ x: -2.2 - Math.random() * 1.5, a: Math.random() * 6.283, core: i % 6 === 0, r: Math.random() }));
    const cCold = new THREE.Color('#5ef2ff'), cHot = new THREE.Color('#ff7a1a'), c = new THREE.Color();

    const P = { n1: 70, run: 1 };
    const st = { n1: 0, n2: 0, egt: 20, start: 0 }; const hN = new Hist(), hE = new Hist();
    return {
      params: P,
      controls: [
        { key: 'run', type: 'button', label: 'Shutdown', labelFn: P => P.run ? 'Fuel cut-off' : 'Start engine', onClick: (P, app) => { P.run = P.run ? 0 : 1; app.ui.toast(P.run ? 'Starter engaged · N2 spooling' : 'Fuel cut-off'); app.sfx.whoosh(); } },
        { key: 'n1', label: 'Thrust lever (N1 target)', min: 21, max: 104, unit: '%' },
      ],
      update(dt, t, P) {
        // two-spool dynamics: N2 leads, N1 lags (spool-up ≈ 5–8 s like real engines)
        const tgt = P.run ? P.n1 : 0;
        const n2t = P.run ? map(tgt, 21, 104, 62, 102) : 0;
        st.n2 = approach(st.n2, n2t, st.n2 < n2t ? 1.8 : 2.5, dt);
        const n1t = P.run && st.n2 > 55 ? map(st.n2, 62, 102, 21, 104) : 0;
        st.n1 = approach(st.n1, n1t, st.n1 < n1t ? 2.6 : 3.0, dt);
        const lit = P.run && st.n2 > 25;
        const egtT = lit ? 380 + st.n2 * 4.6 + Math.max(0, st.n2 - st.n1 * 0.95) * 6 : 20 + st.n2 * 1.5;
        st.egt = approach(st.egt, egtT, 1.6, dt);
        const w1 = st.n1 / 100 * 5000 / 60 * Math.PI * 2 * 0.035, w2 = st.n2 / 100 * 15000 / 60 * Math.PI * 2 * 0.02;
        fan.rotation.x += w1 * dt; lpc.rotation.x += w1 * dt; lpt.rotation.x += w1 * dt; n1Shaft.rotation.x += w1 * dt;
        hpc.rotation.x += w2 * dt; hpt.rotation.x += w2 * dt; n2Shaft.rotation.x += w2 * dt;
        const burn = lit ? clamp((st.egt - 300) / 600, 0, 1) : 0;
        flame.material.setGlow(0.1 + burn * 1.3, heat(0.55 + burn * 0.4));
        exGlow.material.uniforms.uPower.value = burn * 0.7; exGlow.scale.y = 0.01 + burn * 1.6;
        // particles
        const speed = 0.4 + st.n1 / 100 * 3.2;
        for (let i = 0; i < N; i++) {
          const p = P_[i]; p.x += speed * dt * (p.core ? 0.8 : 1);
          if (p.x > 3.6) { p.x = -2.3 - Math.random() * 0.6; p.a = Math.random() * 6.283; }
          let r;
          if (p.x < -1.4) r = (p.core ? 0.32 : 0.45) + p.r * (p.core ? 0.2 : 0.5);
          else if (p.core) r = p.x < 1.7 ? map(p.x, -1.4, 0.4, 0.5, 0.36) + p.r * 0.06 : 0.34 + p.r * 0.12 + (p.x - 1.7) * 0.05;
          else r = 0.68 + p.r * 0.3;
          pos[i * 3] = p.x; pos[i * 3 + 1] = Math.cos(p.a) * r; pos[i * 3 + 2] = Math.sin(p.a) * r;
          const h = p.core ? clamp((p.x - 0.4) / 0.6, 0, 1) * burn : 0;
          c.copy(cCold).lerp(cHot, h); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
          alpha[i] = (0.06 + st.n1 / 100 * 0.32) * (p.x < -2.0 ? clamp((p.x + 2.3) / 0.3, 0, 1) : p.x > 3.2 ? clamp((3.6 - p.x) / 0.4, 0, 1) : 1);
        }
        pts.geometry.attributes.position.needsUpdate = pts.geometry.attributes.color.needsUpdate = pts.geometry.attributes.alpha.needsUpdate = true;
        pts.material.uniforms.uSize.value = innerHeight * 0.005;
        hN.push(st.n1, dt); hE.push(st.egt, dt);
      },
      readouts: () => [
        { label: 'N1 (fan)', value: `${st.n1.toFixed(1)} %` }, { label: 'N2 (core)', value: `${st.n2.toFixed(1)} %` },
        { label: 'EGT', value: `${Math.round(st.egt)} °C`, level: st.egt > 950 ? 'crit' : st.egt > 880 ? 'warn' : '' },
        { label: 'Thrust', value: `${Math.round(Math.pow(st.n1 / 100, 2.2) * 150)} kN` },
        { label: 'Fuel flow', value: `${Math.round(Math.pow(st.n1 / 100, 2) * 5200 + (st.n2 > 25 ? 300 : 0))} kg/h` },
        { label: 'Fan speed', value: `${Math.round(st.n1 / 100 * 5000)} RPM` },
      ],
      graph(g, w, h) { hN.draw(g, w, h, 0, 110, '#5ef2ff'); hE.draw(g, w, h, 0, 1000, '#ff9b3d'); legend(g, [['N1 %', '#5ef2ff'], ['EGT °C', '#ff9b3d']]); },
    };
  },
};
