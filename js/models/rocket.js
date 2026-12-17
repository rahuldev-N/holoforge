import * as THREE from 'three';
import { G, MAT, S } from '../builder.js';
import { plumeMaterial } from '../materials.js';
import { Hist, approach, clamp, legend, heat, untintPart } from './util.js';

export default {
  id: 'rocket', name: 'Rocket Engine', category: 'Aerospace', view: [0.12, -0.6], scale: 1.1,
  blurb: 'Gas-generator LOX/kerosene engine: turbopump, injector, regen-cooled chamber and bell nozzle. Ignite it and throttle the plume.',
  icon: '<path d="M26 6h12v10l6 6v10H20V22l6-6z"/><path d="M24 32l-6 22h28l-6-22"/><path d="M28 56l-2 6M36 56l2 6M32 56v6"/>',
  build(b) {
    const copper = S('#c46b3a', 1, 0.3), inconel = S('#9aa1a8', 0.9, 0.35), dark = S('#3a3f45', 0.8, 0.4);
    b.part('Gimbal + Thrust Frame', { info: 'Carries the full thrust into the vehicle. A ball gimbal and two hydraulic actuators swing the engine about ±5° to steer.', specs: { Gimbal: '±5°', Actuators: '2 × hydraulic', Load: '≈850 kN' }, explode: [0, 3.2, 0] },
      b.mesh(G.cyl(0.18, 0.55, 0.6, 32), dark, [0, 1.95, 0]), b.mesh(G.sph(0.2, 24, 12), MAT.steel, [0, 2.3, 0]),
      b.mesh(G.merge([0, 1].map(i => G.xf(G.cyl(0.05, 0.05, 1.2, 12), { p: [(i ? 1 : -1) * 0.55, 1.8, 0.2], r: [0, 0, (i ? -1 : 1) * 0.45] }))), MAT.steel));
    b.part('Injector Head', { info: 'Hundreds of paired orifices spray LOX and kerosene so the jets collide, atomise and mix. Injector design sets combustion stability and efficiency.', specs: { Elements: '≈300 pintle/coaxial', 'Mixture ratio': '2.36 O/F', 'ΔP': '≈20 % of Pc' }, explode: [0, 1.7, 0] },
      b.mesh(G.cyl(0.5, 0.5, 0.28, 48), inconel, [0, 1.42, 0]), b.mesh(G.sph(0.5, 48, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.45, 1), inconel, [0, 1.56, 0]));
    const chamberGlow = b.glow(G.lathe([[0.4, 1.25], [0.4, 0.55], [0.22, 0.15], [0.2, 0.1]], 40), '#ff7a1a', 0.2, [0, 0, 0], [0, 0, 0], { double: true });
    const chamber = b.part('Combustion Chamber', { info: 'Copper-alloy liner with milled cooling channels. Kerosene flows through them before injection (regenerative cooling), holding the wall below ~800 K against 3500 K gas.', specs: { 'Chamber pressure': '≈97 bar', 'Gas temp': '≈3500 K', Cooling: 'Regenerative', Liner: 'Copper alloy' }, explode: [0, 0.4, 0] },
      b.mesh(G.lathe([[0.46, 1.28], [0.46, 0.55], [0.27, 0.15], [0.25, 0.08]], 48), copper, [0, 0, 0]), chamberGlow,
      b.mesh(G.merge(Array.from({ length: 6 }, (_, i) => G.xf(G.tor(0.47, 0.02, 6, 48), { p: [0, 0.6 + i * 0.12, 0], r: [Math.PI / 2, 0, 0] }))), copper));
    const bell = []; for (let i = 0; i <= 20; i++) { const t = i / 20; bell.push([0.25 + 0.95 * Math.pow(t, 0.62), 0.08 - t * 2.35]); }
    const nozzleGlow = b.glow(G.lathe(bell.slice(0, 8).map(([r, y]) => [r * 0.97, y]), 40), '#ff5a1a', 0.1, [0, 0, 0], [0, 0, 0], { double: true });
    const plume = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 1, 48, 1, true), plumeMaterial('#ffe2b0', '#ff5a1a'));
    plume.geometry.translate(0, -0.5, 0); plume.position.y = -2.27; plume.scale.set(1, 0.01, 1);
    const plumeCore = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.95, 1, 32, 1, true), plumeMaterial('#ffffff', '#ffb070'));
    plumeCore.geometry.translate(0, -0.5, 0); plumeCore.position.y = -2.27; plumeCore.scale.set(1, 0.01, 1);
    const nozzle = b.part('Bell Nozzle', { info: 'Converging–diverging nozzle. Gas reaches Mach 1 at the narrow throat and accelerates to ≈Mach 3.5 in the bell, turning pressure into exhaust velocity. Expansion ratio 16:1.', specs: { 'Expansion ratio': '16 : 1', 'Exit velocity': '≈2.8 km/s', Throat: '0.25 m radius', Material: 'Niobium alloy skirt' }, explode: [0, -2.2, 0] },
      b.mesh(G.lathe(bell, 64), S('#7d6a5c', 0.85, 0.35, { double: true }), [0, 0, 0]), nozzleGlow,
      b.mesh(G.merge(Array.from({ length: 5 }, (_, i) => { const t = (i + 1) / 6, r = 0.25 + 0.95 * Math.pow(t, 0.62) + 0.015; return G.xf(G.tor(r, 0.015, 6, 64), { p: [0, 0.08 - t * 2.35, 0], r: [Math.PI / 2, 0, 0] }); })), copper));
    b.addFx(plume, nozzle.obj); b.addFx(plumeCore, nozzle.obj);
    // turbopump on a shared shaft (vertical, beside the chamber)
    const turbineRotor = b.group(b.mesh(G.blades(26, 0.08, 0.3, 0.07, 0.02, 0.9).rotateZ(Math.PI / 2), S('#e0e4e8', 0.9, 0.3, { hg: 0.4 })));
    const loxImp = b.group(b.mesh(G.blades(8, 0.05, 0.26, 0.14, 0.03, 0.3, 0.05).rotateZ(Math.PI / 2), MAT.alu));
    const fuelImp = b.group(b.mesh(G.blades(8, 0.05, 0.22, 0.14, 0.03, 0.3, 0.05).rotateZ(Math.PI / 2), MAT.alu));
    turbineRotor.position.set(1.05, 1.15, 0); loxImp.position.set(1.05, 0.55, 0); fuelImp.position.set(1.05, -0.05, 0);
    const tp = b.part('Turbopump: Turbine', { info: 'An impulse turbine spun by gas-generator exhaust. It drives both pumps on one shaft at about 36 000 RPM, producing ≈7 MW from a machine the size of a suitcase.', specs: { Speed: '≈36 000 RPM', Power: '≈7 MW', Drive: 'Gas-generator exhaust' }, explode: [2.4, 1.4, 0] },
      turbineRotor, b.mesh(G.tor(0.36, 0.1, 12, 48).rotateX(Math.PI / 2), inconel, [1.05, 1.15, 0]), b.mesh(G.cyl(0.03, 0.03, 1.5, 12), MAT.steel, [1.05, 0.55, 0]));
    const lp = b.part('LOX Pump', { info: 'Centrifugal pump raising liquid oxygen (−183 °C) from tank pressure to ≈120 bar. An inducer stage ahead of it prevents cavitation.', specs: { Fluid: 'Liquid oxygen, −183 °C', Outlet: '≈120 bar', Flow: '≈200 kg/s' }, explode: [2.8, 0.5, 0.8], tint: '#7fb8ff' },
      loxImp, b.mesh(G.sph(0.32, 32, 16).scale(1, 0.6, 1), S('#5b7fa8', 0.8, 0.35, { opacity: 0.6 }), [1.05, 0.55, 0]));
    const fp = b.part('Fuel Pump', { info: 'Pumps RP-1 kerosene. Part of its flow is routed through the chamber cooling channels first.', specs: { Fluid: 'RP-1 kerosene', Outlet: '≈130 bar', Flow: '≈85 kg/s' }, explode: [2.8, -0.6, -0.8], tint: '#ffb070' },
      fuelImp, b.mesh(G.sph(0.28, 32, 16).scale(1, 0.6, 1), S('#a8785b', 0.8, 0.35, { opacity: 0.6 }), [1.05, -0.05, 0]));
    const ggGlow = b.glow(G.cyl(0.04, 0.12, 0.08, 16), '#ff7a1a', 0.1, [0.75, -1.95, -0.55]);
    b.part('Gas Generator + Exhaust', { info: 'A small fuel-rich combustor whose gas spins the turbine, then dumps overboard through this duct: the "gas-generator cycle". Simple and robust, at a cost of ~3% efficiency.', specs: { Cycle: 'Open gas-generator', 'Mixture': 'Fuel-rich (cool gas)', Share: '≈3 % of propellant' }, explode: [1.6, -1.2, -1.6] },
      b.mesh(G.cyl(0.13, 0.13, 0.4, 24), inconel, [1.05, 1.65, -0.3]), b.mesh(G.tube([[1.05, 1.25, -0.2], [0.95, 0.6, -0.5], [0.8, -0.8, -0.55], [0.75, -1.9, -0.55]], 0.08, 48, 10), dark), ggGlow);
    b.part('Propellant Feed Lines', { info: 'High-pressure ducts with bellows joints that flex as the engine gimbals. Blue: LOX. Orange: kerosene.', specs: { LOX: '≈120 bar', Fuel: '≈130 bar', Joints: 'Gimballed bellows' }, explode: [-1.6, 0.6, 0] },
      b.mesh(G.tube([[1.05, 0.55, 0.3], [0.7, 0.9, 0.5], [0.3, 1.45, 0.55], [0, 1.6, 0.35]], 0.06, 48, 8), S('#7fb8ff', 0.6, 0.3)),
      b.mesh(G.tube([[1.05, -0.05, -0.3], [0.65, 0.05, -0.55], [0.47, 0.2, -0.2], [0.47, 0.5, 0]], 0.055, 48, 8), S('#ffb070', 0.6, 0.3)),
      b.mesh(G.tube([[-0.2, 2.6, 0], [-0.6, 2.2, 0], [-0.65, 1.5, 0.2], [-0.25, 1.4, 0.45]], 0.07, 48, 8), S('#7fb8ff', 0.6, 0.3)));
    const igGlow = b.glow(G.sph(0.05, 12, 8), '#3dff9b', 0.1, [-0.55, 1.45, -0.35]);
    b.part('TEA-TEB Igniter', { info: 'A pyrophoric mix that bursts into green flame on contact with LOX. It lights the chamber and gas generator; the green flash is visible at every startup.', specs: { Fluid: 'Triethylaluminium-triethylborane', Flame: 'Green', Restarts: 'limited by cartridge volume' }, explode: [-1.4, 1.6, -0.6] },
      b.mesh(G.cyl(0.07, 0.07, 0.35, 16), MAT.steel, [-0.55, 1.6, -0.35]), igGlow);

    const P = { throttle: 80, of: 236, run: 0 };
    const st = { pc: 0, spool: 0, ign: 0, t0: 0, F: 0, temp: 0 }; const hF = new Hist();
    return {
      params: P,
      controls: [
        { key: 'run', type: 'button', label: 'Ignite', labelFn: P => P.run ? 'Shut down' : 'Ignite', onClick: (P, app) => { P.run = P.run ? 0 : 1; st.ign = P.run ? 1 : 0; app.ui.toast(P.run ? 'Ignition sequence start' : 'Engine shutdown'); app.sfx.whoosh(); } },
        { key: 'throttle', label: 'Throttle', min: 40, max: 100, unit: '%' },
        { key: 'of', label: 'Mixture ratio O/F', min: 200, max: 280, fmt: v => (v / 100).toFixed(2) },
      ],
      update(dt, t, P) {
        const thr = P.run ? P.throttle / 100 : 0;
        st.spool = approach(st.spool, thr, P.run ? 0.7 : 0.35, dt);
        st.ign = Math.max(0, st.ign - dt * 0.8);
        const effOF = 1 - Math.abs(P.of / 100 - 2.36) * 0.35;
        st.pc = st.spool * 97 * effOF; st.F = st.spool * 845 * effOF;
        st.temp = approach(st.temp, st.spool, 2.5, dt);
        const w = st.spool * 36000 / 60 * Math.PI * 2 * 0.004 + 0.0;
        turbineRotor.rotation.y += w * dt; loxImp.rotation.y += w * dt; fuelImp.rotation.y += w * dt;
        const flick = 0.88 + 0.12 * Math.sin(t * 61) * Math.sin(t * 23);
        plume.material.uniforms.uPower.value = st.spool * flick; plumeCore.material.uniforms.uPower.value = st.spool * 0.9 * flick;
        const L = 0.01 + st.spool * (3.2 + (P.of / 100 - 2) * 0.8);
        plume.scale.set(1 + st.spool * 0.12, L, 1 + st.spool * 0.12); plumeCore.scale.set(1, L * 0.75, 1);
        chamberGlow.material.setGlow(0.2 + st.temp * 2.4, heat(0.4 + st.temp * 0.55));
        nozzleGlow.material.setGlow(st.temp * 2.2, heat(0.5 + st.temp * 0.45));
        ggGlow.material.setGlow(st.spool * 3);
        igGlow.material.setGlow(st.ign > 0.6 ? 4 : 0.1 + st.ign);
        untintPart(chamber, st.temp * 0.7, heat(0.65));
        hF.push(st.F, dt);
      },
      readouts: (P) => [
        { label: 'Thrust (SL)', value: `${Math.round(st.F)} kN` },
        { label: 'Chamber pressure', value: `${st.pc.toFixed(1)} bar` },
        { label: 'Turbopump', value: `${Math.round(st.spool * 36000).toLocaleString()} RPM` },
        { label: 'Propellant flow', value: `${Math.round(st.F * 1000 / (282 * 9.81))} kg/s` },
        { label: 'Isp (sea level)', value: st.spool > 0.05 ? `${Math.round(282 * (1 - Math.abs(P.of / 100 - 2.36) * 0.35))} s` : '—' },
        { label: 'State', value: P.run ? (st.spool < P.throttle / 100 * 0.9 ? 'Spooling' : 'Mainstage') : st.spool > 0.02 ? 'Shutdown' : 'Safe', level: P.run ? 'warn' : '' },
      ],
      graph(g, w, h) { hF.draw(g, w, h, 0, 900, '#ff9b3d'); legend(g, [['Thrust kN', '#ff9b3d']]); },
    };
  },
};
