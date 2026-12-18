import * as THREE from 'three';
import { G, MAT, S } from '../builder.js';
import { plumeMaterial, pointsMaterial } from '../materials.js';
import { Hist, approach, clamp, legend, heat, map } from './util.js';

// Two-spool, high-bypass, separate-flow turbofan in the CFM56 / LEAP / GE90 family.
// Axis = X (inlet at −X, exhaust at +X). Units ≈ metres ÷ 1 (fan tip radius 0.98).
// Every module is a real assembly: rotor blades on disks, stator rows, casings, bearings and sumps,
// the accessory drive train, accessories, externals, nacelle and a working cascade thrust reverser.

const TAU = Math.PI * 2, D = Math.PI / 180;
const polar = (r, deg) => [r * Math.cos(deg * D), r * Math.sin(deg * D)];          // [y, z]; 0° = top, 180° = bottom
const at = (x, r, deg) => [x, ...polar(r, deg)];
const AX = g => g.rotateZ(Math.PI / 2);                                              // cylinder Y-axis → X-axis
const shell = (outer, t, seg = 64, ps = 0, pl = TAU) => G.latheX([...outer, ...outer.map(([r, x]) => [r - t, x]).reverse(), outer[0]], seg, ps, pl);
const band = (r0, r1, x0, x1, seg = 64) => G.latheX([[r0, x0], [r1, x0], [r1, x1], [r0, x1], [r0, x0]], seg);
const torus = (R, r, x, seg = 64) => G.tor(R, r, 8, seg).rotateY(Math.PI / 2).translate(x, 0, 0);
// turbine / compressor disk: thick bore, thin web, wide rim (the classic "dumbbell" section)
const disk = (rB, rR, w, x, seg = 48) => {
  const b = w / 2, wb = w * 0.12, rim = w * 0.38, h = (rR - rB) * 0.28;
  return G.latheX([[rB, x - b], [rB + h, x - b], [rB + h + 0.012, x - wb], [rR - 0.02, x - wb], [rR - 0.012, x - rim], [rR, x - rim], [rR, x + rim], [rR - 0.012, x + rim], [rR - 0.02, x + wb], [rB + h + 0.012, x + wb], [rB + h, x + b], [rB, x + b], [rB, x - b]], seg);
};
// rolling-element bearing around the X axis
const bearing = (rIn, rOut, w, x, type = 'ball') => {
  const t = (rOut - rIn) * 0.22, mid = (rIn + rOut) / 2, e = (rOut - rIn - 2 * t) * 0.46, n = Math.max(10, Math.round(TAU * mid / (e * 2.6)));
  const parts = [band(rIn, rIn + t, x - w / 2, x + w / 2, 40), band(rOut - t, rOut, x - w / 2, x + w / 2, 40)];
  const el = type === 'ball' ? G.sph(e, 10, 8) : AX(G.cyl(e, e, w * 0.8, 10));
  for (let i = 0; i < n; i++) parts.push(G.xf(el, { p: at(x, mid, i / n * 360) }));
  parts.push(band(mid - e * 0.25, mid + e * 0.25, x - w * 0.47, x - w * 0.4, 40), band(mid - e * 0.25, mid + e * 0.25, x + w * 0.4, x + w * 0.47, 40)); // cage rails
  return G.merge(parts);
};
// tube along a polyline of [x, r, deg] points
const pipe = (pts, r) => G.tube(pts.map(([x, rr, d]) => at(x, rr, d)), r, Math.max(16, pts.length * 12), 8);

export default {
  id: 'jet', name: 'Turbofan Jet Engine', category: 'Aerospace', view: [0.3, -0.75], scale: 1.1,
  blurb: 'High-bypass two-spool turbofan, complete inside: fan, booster, 10-stage compressor, annular combustor, HP and LP turbines, bearings, gearbox, accessories and a working thrust reverser.',
  icon: '<path d="M6 20h40l12 8v8l-12 8H6z"/><path d="M12 20v24M18 24v16M24 26v12M30 26v12M36 24v16"/><circle cx="9" cy="32" r="4"/>',
  build(b) {
    // ---------------------------------------------------------------- materials
    const ti = S('#b8c0c8', 0.95, 0.28, { hg: 0.07, noEdges: true, double: true });
    const tiDark = S('#8e969e', 0.9, 0.35, { hg: 0.05, noEdges: true, double: true });
    const nickel = S('#9a7f6a', 0.9, 0.35, { hg: 0.07, noEdges: true, double: true });
    const tbc = S('#d7cfc0', 0.3, 0.55, { hg: 0.08, noEdges: true, double: true, holo: '#ffc88a' });   // ceramic thermal-barrier coat
    const carbon = S('#3b4149', 0.35, 0.32, { hg: 0.22, edgeAngle: 45, double: true, holo: '#a9e6ff' });
    const tiFrame = S('#8e969e', 0.9, 0.35, { hg: 0.05, edgeAngle: 50, double: true });
    const steel = { ...MAT.steel, hg: 0.3 }, alu = { ...MAT.alu, hg: 0.3 };
    const cowlM = S('#e4e8ec', 0.3, 0.45, { double: true, edgeAngle: 40, hg: 0.3 });
    const glassy = (o, c = '#c3c9cf') => S(c, 0.8, 0.35, { opacity: o, double: true, edgeAngle: 40, hg: 0.18 });
    const kevlar = S('#d8c27a', 0.1, 0.65, { edgeAngle: 40, hg: 0.3 });
    const brass = S('#c8a24a', 1, 0.3, { hg: 0.35 }), black = MAT.black, hose = S('#5a6068', 0.6, 0.45, { noEdges: true });

    // ================================================================= NACELLE
    b.part('Inlet Cowl', { info: 'Front of the nacelle. The rounded lip feeds the fan smooth, even air at any angle of attack and in crosswind. Hot bleed air keeps the lip free of ice, and acoustic honeycomb panels inside absorb fan noise.', specs: { Structure: 'Aluminium lip + composite barrel', 'Anti-ice': 'Engine bleed air (≈200 °C)', Liner: 'Acoustic honeycomb' }, explode: [-1.2, 2.6, 0] },
      b.mesh(G.latheX([[0.99, -1.58], [0.985, -1.75], [0.975, -1.9], [1.0, -2.02], [1.05, -2.075], [1.09, -2.09], [1.14, -2.075], [1.2, -2.02], [1.26, -1.88], [1.29, -1.7], [1.3, -1.58], [0.99, -1.58]], 72), cowlM),
      b.mesh(torus(1.07, 0.012, -2.04, 72), S('#d0a060', 1, 0.3)));                                                    // piccolo anti-ice tube
    const cowlHalf = (ps) => shell([[1.3, -1.58], [1.305, -1.2], [1.3, -0.8], [1.28, -0.55]], 0.04, 48, ps, Math.PI);
    b.part('Fan Cowl (left)', { info: 'Left fan cowl door. Hinged at the top like a gull wing, it opens for access to the gearbox and accessories. It carries no structural load: it is only an aerodynamic fairing.', specs: { Material: 'Carbon-fibre composite', Hinge: 'Top, 3 hinges', Latches: 'Bottom, 3 hook latches' }, explode: [0, 0.3, 2.8] }, b.mesh(cowlHalf(-Math.PI / 2), cowlM));
    b.part('Fan Cowl (right)', { info: 'Right fan cowl door, the mirror of the left. Hold-open rods prop both doors up during maintenance.', specs: { Material: 'Carbon-fibre composite', Access: 'AGB, oil tank, FADEC' }, explode: [0, 0.3, -2.8] }, b.mesh(cowlHalf(Math.PI / 2), cowlM));

    // ================================================================= FAN MODULE (N1)
    const spinner = b.group(
      b.mesh(G.latheX([[0, -2.0], [0.1, -1.92], [0.2, -1.76], [0.27, -1.6], [0.3, -1.52]], 48), S('#e8ecf0', 0.8, 0.3)),
      b.mesh(G.tube(Array.from({ length: 24 }, (_, i) => { const t = i / 23, x = -1.99 + t * 0.45, r = t < 0.17 ? t / 0.17 * 0.1 : t < 0.53 ? 0.1 + (t - 0.17) / 0.36 * 0.1 : 0.2 + (t - 0.53) / 0.47 * 0.085; return [x, ...polar(r + 0.004, t * 200)]; }), 0.006, 48, 6), black));
    b.part('Spinner', { info: 'Rotating nose cone that guides air into the fan root and sheds ice through its shape. The painted spiral tells ground crew at a glance that the fan is turning.', specs: { Shape: 'Conical / elliptical', 'Anti-ice': 'Shape-shedding (no heating)', Rotates: 'With the fan (N1)' }, explode: [-2.6, 0, 0] }, spinner);
    const fan = b.group(
      b.mesh(G.airfoils(22, 0.3, 0.975, { chord: [0.3, 0.46], thick: 0.07, stagger: [0.5, 1.08], camber: 0.07, sweep: 0.05, lean: -0.03, S: 10, M: 9, x: -1.37 }), carbon),
      b.mesh(disk(0.14, 0.29, 0.2, -1.37), tiDark), b.mesh(band(0.29, 0.305, -1.52, -1.22), tiDark));
    b.part('Fan Blades + Disk (N1)', { info: 'Wide-chord swept fan. It pushes about ten times more air around the core (bypass) than through it and makes roughly 80 % of the thrust, at a far lower exhaust speed than a jet core: that is why turbofans are efficient and quieter. Each blade slides into a dovetail slot in the titanium disk.', specs: { Blades: '22, swept wide-chord', Material: '3D-woven carbon composite, titanium leading edge', Diameter: '≈2 m', 'Bypass ratio': '≈10 : 1', 'Tip speed': '≈Mach 1.4' }, explode: [-2.0, 0, 0] }, fan);
    b.part('Fan Case (containment)', { info: 'Armoured ring around the fan. If a blade ever breaks off it must stay inside the engine: the case is wrapped in many layers of Kevlar, and certification requires a real blade-off test at full power. An abradable rub strip lets the blade tips run with almost zero gap.', specs: { Structure: 'Aluminium/composite barrel', Containment: 'Kevlar wrap', 'Tip gap': '< 2 mm (abradable strip)', Test: 'Blade-off at max N1' }, explode: [-0.4, 2.6, 0] },
      b.mesh(shell([[1.0, -1.6], [1.0, -0.6]], 0.012, 72), glassy(0.45)),
      b.mesh(band(1.0, 1.06, -1.55, -1.18, 72), kevlar),
      b.mesh(band(0.985, 0.99, -1.53, -1.2, 72), S('#9aa4ad', 0.2, 0.8, { noEdges: true })),
      ...[-1.6, -1.1, -0.85, -0.62].map(x => b.mesh(band(1.0, 1.045, x - 0.012, x + 0.012, 72), alu)));
    b.part('Outlet Guide Vanes', { info: 'A ring of fixed vanes behind the fan. The fan leaves the air swirling; the OGVs turn it straight again so the bypass stream exits axially and its swirl energy becomes thrust instead of being wasted.', specs: { Vanes: '44', Material: 'Composite / aluminium', Function: 'De-swirl bypass flow' }, explode: [0.4, 2.6, 0] },
      b.mesh(G.airfoils(44, 0.6, 1.0, { chord: [0.13, 0.13], thick: 0.08, stagger: [-0.35, -0.3], camber: 0.09, S: 3, M: 6, x: -0.89, tip: false }), S('#c6ccd2', 0.6, 0.35, { hg: 0.18, edgeAngle: 50, double: true })));
    b.part('Fan Frame', { info: 'The engine\'s main forward structure. Thick struts tie the core to the fan case and carry the forward engine mount and the No.1, 2 and 3 bearing loads. The radial drive shaft to the gearbox runs inside the bottom strut, and variable bleed valves in the hub dump booster air into the bypass at low power to prevent stall.', specs: { Struts: '8 bypass + 8 core', Material: 'Titanium', Carries: 'Fwd mount, Nos.1–3 bearings', Houses: 'Radial drive shaft, VBVs' }, explode: [1.0, 2.6, 0] },
      b.mesh(band(1.0, 1.04, -0.75, -0.6, 72), tiDark),
      b.mesh(G.airfoils(8, 0.6, 1.0, { chord: [0.15, 0.15], thick: 0.26, stagger: [0, 0], camber: 0, S: 1, M: 6, x: -0.675, phase: TAU / 16 }), tiDark),
      b.mesh(shell([[0.6, -0.8], [0.6, -0.55]], 0.02, 64), tiDark),
      b.mesh(G.airfoils(8, 0.31, 0.49, { chord: [0.14, 0.14], thick: 0.2, stagger: [0, 0], camber: 0, S: 1, M: 6, x: -0.66, phase: TAU / 16 }), tiDark),
      b.mesh(shell([[0.5, -0.75], [0.47, -0.56]], 0.015, 48), tiDark), b.mesh(shell([[0.33, -0.75], [0.28, -0.56]], 0.015, 48), tiDark),
      b.mesh(G.merge(Array.from({ length: 12 }, (_, i) => G.xf(G.box(0.05, 0.012, 0.035), { p: at(-0.7, 0.58, i * 30 + 15), r: [(i * 30 + 15) * D, 0, 0] }))), steel)); // VBV doors

    // ================================================================= BOOSTER (LPC, N1)
    const bHub = x => 0.31 + (x + 1.15) / 0.4 * 0.02, bTip = x => 0.55 - (x + 1.15) / 0.4 * 0.05;
    const boost = b.group(
      ...[-1.08, -0.96, -0.84].map((x, i) => b.mesh(G.airfoils(64 + i * 6, bHub(x), bTip(x) - 0.004, { chord: [0.075, 0.065], thick: 0.07, stagger: [0.7, 0.95], camber: 0.08, S: 3, M: 6, x }), ti)),
      b.mesh(shell([[0.31, -1.22], [0.335, -0.78]], 0.02, 48), tiDark),
      b.mesh(G.latheX([[0.29, -1.26], [0.31, -1.22], [0.3, -1.22], [0.28, -1.26]], 48), tiDark));
    b.part('Booster Rotor (LPC)', { info: 'Three-stage low-pressure compressor bolted to the back of the fan disk, so it turns at fan speed. It raises the pressure of the core air about 2× before the high-pressure compressor.', specs: { Stages: '3', 'Pressure ratio': '≈2 : 1', Spool: 'N1 (with fan)', Material: 'Titanium' }, explode: [-1.4, 0, 0] }, boost);
    b.part('Booster Stators + Splitter', { info: 'The splitter lip divides the fan air: the inner ~9 % goes into the core, the rest into the bypass duct. Behind it, inlet guide vanes and stator rows between the booster rotors turn the flow for the next stage.', specs: { Rows: 'IGV + 3 stator', Splitter: 'Anti-iced lip', Split: '≈1 : 10 core : bypass' }, explode: [-1.6, -1.4, 0] },
      b.mesh(G.latheX([[0.55, -1.15], [0.575, -1.2], [0.6, -1.17], [0.6, -0.8], [0.57, -0.8], [0.552, -0.9], [0.55, -1.15]], 64), glassy(0.5, '#c6ccd2')),
      ...[-1.13, -1.02, -0.9, -0.78].map((x, i) => b.mesh(G.airfoils(72 + i * 4, bHub(x) + 0.004, bTip(x), { chord: [0.06, 0.06], thick: 0.07, stagger: [-0.45, -0.5], camber: 0.07, S: 2, M: 5, x, tip: false }), tiDark)));

    // ================================================================= HIGH-PRESSURE COMPRESSOR (N2)
    const hHub = x => 0.27 + (x + 0.55) / 0.8 * 0.07, hTip = x => 0.46 - (x + 0.55) / 0.8 * 0.08;
    const hpcX = Array.from({ length: 10 }, (_, i) => -0.5 + i * 0.08);
    const hpc = b.group(
      ...hpcX.map((x, i) => b.mesh(G.airfoils(38 + i * 5, hHub(x), hTip(x) - 0.003, { chord: [0.055 - i * 0.002, 0.05 - i * 0.002], thick: 0.06, stagger: [0.75, 0.95], camber: 0.07, S: 3, M: 6, x }), ti)),
      ...hpcX.map((x, i) => b.mesh(disk(0.15, hHub(x), 0.05, x, 40), i < 3 ? ti : nickel)),
      b.mesh(G.merge(hpcX.slice(0, -1).map((x, i) => band(hHub(x) - 0.012, hHub(x) - 0.004, x, hpcX[i + 1], 40))), tiDark),
      b.mesh(shell([[0.27, -0.53], [0.2, -0.57], [0.142, -0.6]], 0.008, 40), tiDark), b.mesh(shell([[0.34, 0.25], [0.24, 0.29], [0.142, 0.31]], 0.008, 40), nickel));
    b.part('HP Compressor Rotor', { info: 'Ten stages of ever-smaller blades on welded disks spin at ~15 000 RPM and squeeze the air about 22× (≈40× overall with fan and booster). The air leaves at ~600 °C just from compression, which is why the rear disks are nickel alloy instead of titanium.', specs: { Stages: '10', 'Pressure ratio': '≈22 : 1', Speed: '≈15 000 RPM (N2)', Material: 'Ti front, Ni alloy rear' }, explode: [-0.6, 0, 0] }, hpc);
    const vsvRows = [-0.545, -0.46, -0.38, -0.3];
    b.part('HPC Stator Case + Variable Vanes', { info: 'The casing holds a stator row behind every rotor. The first four rows are variable stator vanes (VSVs): levers on the outside, linked by unison rings and two fuel-driven actuators, twist them as speed changes so the front stages never stall. Bleed ports here supply cabin air and anti-ice.', specs: { 'Stator rows': 'IGV + 10', Variable: 'IGV + 3 stages', Actuation: 'Unison rings, fueldraulic actuators', Bleed: 'Stages 4 and 9' }, explode: [-0.9, -1.4, 0] },
      b.mesh(shell([[0.475, -0.58], [0.395, 0.27]], 0.012, 64), glassy(0.32)),
      ...[-0.545, ...hpcX.map(x => x + 0.04)].map((x, i) => b.mesh(G.airfoils(44 + i * 5, hHub(x) + 0.003, hTip(x), { chord: [0.045, 0.04], thick: 0.06, stagger: [-0.5, -0.55], camber: 0.07, S: 2, M: 5, x, tip: false }), tiDark)),
      b.mesh(G.merge(vsvRows.flatMap((x, k) => { const n = 44 + k * 5, r = hTip(x) + 0.03; return Array.from({ length: n }, (_, i) => G.xf(G.box(0.03, 0.006, 0.008), { p: at(x + 0.012, r, i / n * 360), r: [i / n * TAU, 0, 0] })); })), steel),
      ...vsvRows.map(x => b.mesh(torus(hTip(x) + 0.032, 0.005, x + 0.026), steel)),
      ...[95, 265].map(d => b.mesh(pipe([[-0.56, 0.5, d], [-0.3, 0.5, d]], 0.014), hose)),
      b.mesh(torus(0.46, 0.012, -0.24), steel), b.mesh(torus(0.43, 0.012, 0.15), steel));

    // ================================================================= COMBUSTION SECTION
    b.part('Combustor + Diffuser Case', { info: 'Pressure vessel around the combustor at full compressor pressure (~40 bar). Air leaves the compressor through diffuser vanes that slow it down so the flame cannot be blown out. Bosses on the case hold the fuel nozzles and igniters.', specs: { Pressure: '≈40 bar', Material: 'Nickel alloy', Diffuser: '60 exit guide vanes' }, explode: [0, -1.4, 0] },
      b.mesh(shell([[0.535, 0.27], [0.55, 0.4], [0.55, 0.86]], 0.012, 64), glassy(0.28, '#b9a99a')),
      b.mesh(shell([[0.225, 0.31], [0.215, 0.84]], 0.01, 48), glassy(0.4, '#b9a99a')),
      b.mesh(G.airfoils(60, 0.335, 0.385, { chord: [0.03, 0.03], thick: 0.1, stagger: [-0.2, -0.2], camber: 0.05, S: 1, M: 4, x: 0.3, tip: false }), nickel),
      b.mesh(shell([[0.385, 0.29], [0.5, 0.4]], 0.006, 48), nickel), b.mesh(shell([[0.34, 0.29], [0.29, 0.4]], 0.006, 48), nickel),
      b.mesh(G.merge(Array.from({ length: 20 }, (_, i) => G.xf(G.cyl(0.022, 0.022, 0.03, 10), { p: [0.4, ...polar(0.56, i * 18)], r: [i * 18 * D, 0, 0] }))), nickel),
      ...[0.27, 0.86].map(x => b.mesh(band(0.535, 0.565, x - 0.008, x + 0.008, 64), nickel)));
    const flame = b.glow(G.latheX([[0.34, 0.43], [0.44, 0.47], [0.45, 0.66], [0.36, 0.8]], 48), '#ff7a1a', 0.2, [0, 0, 0], [0, 0, 0], { double: true });
    b.part('Combustor Liner + Dome', { info: 'Annular combustion chamber. 20 swirler cups in the dome spin the air so fuel mixes and burns in a stable vortex at ~2000 °C, hotter than the liner can survive. Thousands of tiny effusion-cooling holes and a ceramic coat keep the wall about 1000 °C cooler; big dilution holes then mix in air to cool the gas for the turbine.', specs: { Type: 'Annular, lean-burn', Swirlers: '20', 'Flame temp': '≈2000 °C', Cooling: 'Effusion holes + TBC', Fuel: 'Jet-A' }, explode: [0, 1.3, 0] },
      b.mesh(shell([[0.485, 0.42], [0.48, 0.6], [0.465, 0.82]], 0.008, 64), S('#a99484', 0.85, 0.4, { opacity: 0.5, double: true })),
      b.mesh(shell([[0.315, 0.42], [0.318, 0.6], [0.34, 0.82]], 0.008, 64), S('#a99484', 0.85, 0.4, { opacity: 0.5, double: true })),
      b.mesh(band(0.31, 0.485, 0.415, 0.425, 64), tbc),
      b.mesh(G.merge(Array.from({ length: 20 }, (_, i) => G.xf(G.tor(0.028, 0.008, 6, 16), { p: [0.41, ...polar(0.4, i * 18)], r: [0, Math.PI / 2, 0] }))), nickel),
      b.mesh(G.merge(Array.from({ length: 40 }, (_, i) => G.xf(G.tor(0.012, 0.003, 4, 10).rotateX(Math.PI / 2), { p: at(0.6, 0.478, i * 9), r: [i * 9 * D, 0, 0] }))), black),
      flame);
    b.part('Fuel Nozzles + Manifold', { info: 'Twenty nozzles spray atomised fuel into the swirlers. Modern tips are 3D-printed as one piece (previously ~20 brazed parts) with a pilot circuit for idle and a main circuit for high power. A manifold ring feeds them all from the fuel pump.', specs: { Nozzles: '20, dual-circuit', Tips: 'Additively manufactured', 'Max fuel flow': '≈5 500 kg/h' }, explode: [-0.9, 1.3, 0] },
      b.mesh(G.merge(Array.from({ length: 20 }, (_, i) => { const d = i * 18; return [
        G.xf(G.cyl(0.009, 0.009, 0.155, 8), { p: [0.395, ...polar(0.48, d)], r: [d * D, 0, 0] }),
        G.xf(AX(G.cyl(0.011, 0.008, 0.035, 10)), { p: at(0.41, 0.4, d) }),
        G.xf(G.cyl(0.018, 0.018, 0.012, 8), { p: [0.395, ...polar(0.57, d)], r: [d * D, 0, 0] })]; }).flat()), steel),
      b.mesh(torus(0.605, 0.009, 0.36, 80), brass),
      b.mesh(G.merge(Array.from({ length: 20 }, (_, i) => pipe([[0.36, 0.605, i * 18], [0.38, 0.6, i * 18 + 2], [0.395, 0.58, i * 18]], 0.004))), brass),
      b.mesh(pipe([[0.36, 0.605, 180], [0.0, 0.6, 180], [-0.5, 0.6, 180], [-0.62, 0.8, 182], [-0.64, 1.08, 182]], 0.011), brass));
    b.part('Igniter Plugs', { info: 'Two high-energy spark plugs reach through the case into the flame zone. They fire only during start and in bad weather (rain, ice, turbulence); once lit the flame sustains itself. Engines alternate between them so a failed one is found early.', specs: { Count: '2', Voltage: '≈15–20 kV, capacitor discharge', 'Used for': 'Start, continuous ignition in bad weather' }, explode: [-0.3, 1.0, 0.9] },
      ...[100, 260].map(d => b.mesh(G.merge([G.xf(G.cyl(0.011, 0.011, 0.15, 10), { p: [0.56, ...polar(0.55, d)], r: [d * D, 0, 0] }), G.xf(G.cyl(0.02, 0.02, 0.025, 6), { p: [0.56, ...polar(0.63, d)], r: [d * D, 0, 0] })]), steel)),
      ...[100, 260].map(d => b.mesh(pipe([[0.56, 0.64, d], [0.45, 0.63, d], [0.15, 0.61, d], [-0.2, 0.6, d]], 0.007), hose)));

    // ================================================================= HIGH-PRESSURE TURBINE (N2)
    b.part('HPT Stage-1 Nozzle (NGV)', { info: 'The hottest metal in the engine: these fixed vanes sit directly in the combustor exit at up to ~1600 °C, above their own melting point. Cooling air flows through internal passages and out of rows of film holes, and a ceramic coat insulates the surface. They accelerate the gas and aim it at the turbine blades.', specs: { Vanes: '40, in pairs', Material: 'Single-crystal Ni + ceramic TBC', 'Gas temp': '≈1600 °C', Cooling: 'Film + impingement' }, explode: [1.0, 1.3, 0] },
      b.mesh(G.airfoils(40, 0.338, 0.465, { chord: [0.055, 0.055], thick: 0.24, stagger: [-1.0, -1.05], camber: 0.14, S: 2, M: 6, x: 0.875, tip: false }), tbc),
      b.mesh(band(0.325, 0.338, 0.85, 0.9, 64), nickel), b.mesh(band(0.465, 0.478, 0.85, 0.9, 64), nickel));
    const hpt = b.group(
      ...[[0.935, 76, 0.462], [1.07, 72, 0.47]].map(([x, n, rO]) => b.mesh(G.airfoils(n, 0.34, rO, { chord: [0.045, 0.04], thick: 0.2, stagger: [0.8, 1.0], camber: 0.15, S: 2, M: 6, x }), tbc)),
      ...[0.935, 1.07].map(x => b.mesh(disk(0.15, 0.34, 0.075, x, 48), nickel)),
      b.mesh(band(0.31, 0.325, 0.96, 1.045, 48), nickel),
      b.mesh(shell([[0.2, 0.86], [0.142, 0.8]], 0.008, 40), nickel), b.mesh(shell([[0.2, 1.1], [0.142, 1.15]], 0.008, 40), nickel));
    b.part('HP Turbine Rotor', { info: 'Two stages of single-crystal nickel blades, each grown as one perfect metal crystal so it resists creep. Every blade extracts more power than a racing car engine: together they drive the whole high-pressure compressor through the N2 shaft. Air from the compressor runs through serpentine channels inside each blade.', specs: { Stages: '2', Material: 'Single-crystal Ni superalloy + TBC', 'Gas temp': '≈1500 °C', Spool: 'N2', 'Power per blade': '≈500 kW' }, explode: [0.9, 0, 0] }, hpt);
    b.part('HPT Case + Clearance Control', { info: 'Casing with the stage-2 nozzle and abradable shroud rings above the blade tips. Active clearance control (ACC) sprays cool air through the manifolds on the outside: the case shrinks a fraction of a millimetre and closes the tip gap in cruise, saving about 1 % fuel.', specs: { Shrouds: 'Abradable / CMC segments', ACC: '4 spray manifolds', Saves: '≈1 % fuel in cruise' }, explode: [0.6, -1.4, 0] },
      b.mesh(shell([[0.495, 0.84], [0.505, 1.14]], 0.012, 64), glassy(0.3, '#b9a99a')),
      b.mesh(G.airfoils(44, 0.338, 0.468, { chord: [0.05, 0.05], thick: 0.22, stagger: [-0.95, -1.0], camber: 0.13, S: 2, M: 5, x: 1.0, tip: false }), tbc),
      ...[[0.915, 0.955], [1.05, 1.09]].map(([a, c]) => b.mesh(band(0.465, 0.478, a, c, 64), S('#8d8478', 0.4, 0.7, { noEdges: true }))),
      ...[0.9, 0.97, 1.04, 1.11].map(x => b.mesh(torus(0.52, 0.007, x, 64), steel)),
      b.mesh(pipe([[-0.24, 0.47, 30], [0.2, 0.58, 30], [0.6, 0.58, 30], [0.86, 0.53, 30], [1.11, 0.53, 30]], 0.012), steel));

    // ================================================================= LOW-PRESSURE TURBINE (N1)
    const lHub = x => 0.335 + (x - 1.15) * 0.03, lTip = x => 0.48 + (x - 1.15) * 0.22;
    const lptX = Array.from({ length: 5 }, (_, i) => 1.22 + i * 0.11);
    const lpt = b.group(
      ...lptX.map((x, i) => b.mesh(G.airfoils(96 + i * 6, lHub(x), lTip(x) - 0.004, { chord: [0.05, 0.045], thick: 0.14, stagger: [0.85, 1.05], camber: 0.14, S: 2, M: 5, x }), nickel)),
      ...lptX.map(x => b.mesh(disk(0.18, lHub(x), 0.045, x, 40), nickel)),
      b.mesh(G.merge(lptX.slice(0, -1).map((x, i) => band(lHub(x) - 0.014, lHub(x) - 0.006, x, lptX[i + 1], 40))), nickel),
      b.mesh(shell([[0.33, 1.68], [0.2, 1.72], [0.062, 1.74]], 0.008, 40), nickel));
    b.part('LP Turbine Rotor', { info: 'Five stages that take the remaining energy from the gas and turn the fan and booster through the long N1 shaft. It turns slowly (~5000 RPM) because the fan tips must stay near the speed of sound, so it needs many stages and wide blades.', specs: { Stages: '5', Spool: 'N1', Drives: 'Fan + booster', Speed: '≈5 000 RPM' }, explode: [1.5, 0, 0] }, lpt);
    b.part('LPT Stators + Case', { info: 'Conical casing that grows with the expanding gas, holding a nozzle-vane row in front of each rotor stage. Like the HPT it has clearance-control air on the outside.', specs: { 'Vane rows': '5', Material: 'Nickel alloy', Shape: 'Conical, flow expands ×3' }, explode: [1.25, -1.4, 0] },
      b.mesh(shell([[0.505, 1.14], [0.635, 1.74]], 0.012, 64), glassy(0.28, '#b9a99a')),
      ...lptX.map((x, i) => b.mesh(G.airfoils(80 + i * 6, lHub(x - 0.055) + 0.004, lTip(x - 0.055), { chord: [0.045, 0.045], thick: 0.16, stagger: [-0.85, -0.95], camber: 0.13, S: 2, M: 5, x: x - 0.055, tip: false }), nickel)),
      ...[1.14, 1.42, 1.74].map(x => b.mesh(band(0.5 + (x - 1.14) * 0.22, 0.53 + (x - 1.14) * 0.22, x - 0.008, x + 0.008, 64), nickel)));
    b.part('Turbine Rear Frame', { info: 'Last structural ring of the core. Its struts straighten the swirl out of the LP turbine and carry the No.5 bearing and the aft engine mount. Oil and vent lines for the aft sump run through the struts.', specs: { Struts: '12', Carries: 'No.5 bearing, aft mount', Material: 'Nickel alloy' }, explode: [2.0, -1.4, 0] },
      b.mesh(band(0.3, 0.335, 1.76, 1.9, 64), nickel), b.mesh(band(0.615, 0.64, 1.76, 1.9, 64), nickel),
      b.mesh(G.airfoils(12, 0.335, 0.615, { chord: [0.13, 0.13], thick: 0.14, stagger: [0, 0], camber: 0, S: 1, M: 6, x: 1.83, tip: false }), nickel),
      b.mesh(shell([[0.3, 1.8], [0.2, 1.82], [0.12, 1.84]], 0.01, 48), nickel));
    const ex = b.part('Core Exhaust Nozzle', { info: 'The core nozzle accelerates the hot gas (~500 °C) out around the centre plug. In a separate-flow engine the cool bypass stream leaves from its own nozzle at the back of the thrust reverser.', specs: { Type: 'Separate-flow, convergent', 'Exit gas': '≈500 °C', Material: 'Nickel alloy' }, explode: [2.5, -1.4, 0] },
      b.mesh(shell([[0.665, 1.88], [0.62, 2.05], [0.52, 2.35]], 0.01, 64), S('#a9a39b', 0.85, 0.35, { double: true })));
    b.part('Centre Plug', { info: 'Cone that shapes the core exhaust as it expands, so the jet leaves smoothly and quietly.', specs: { Shape: 'Conical', Material: 'Nickel alloy / CMC' }, explode: [2.4, 0, 0] },
      b.mesh(G.latheX([[0.0, 1.88], [0.335, 1.88], [0.325, 2.0], [0.25, 2.3], [0.1, 2.6], [0.0, 2.73]], 48), nickel));
    const exGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.75, 1, 40, 1, true).translate(0, -0.5, 0), plumeMaterial('#ffd0a0', '#ff6a2a', { diamonds: 0 }));
    exGlow.rotation.z = Math.PI / 2; exGlow.position.x = 2.35; exGlow.scale.set(1, 0.01, 1); b.addFx(exGlow, ex.obj);

    // ================================================================= SHAFTS + BEARINGS
    const n1Shaft = b.group(b.mesh(G.latheX([[0.045, -1.5], [0.058, -1.5], [0.058, 1.95], [0.045, 1.95], [0.045, -1.5]], 24), steel),
      b.mesh(shell([[0.15, -1.45], [0.1, -1.38], [0.06, -1.3]], 0.008, 32), steel),
      b.mesh(G.merge([-1.42, -0.9, 1.7].map(x => band(0.058, 0.064, x, x + 0.05, 24))), tiDark));
    b.part('N1 Shaft (low-pressure)', { info: 'Long, thin inner shaft from the LP turbine at the back to the fan at the front, running inside the hollow N2 shaft. It carries the full fan torque, tens of thousands of newton-metres, at ~5000 RPM.', specs: { Spool: 'N1: fan + booster + LPT', Speed: '≈5 000 RPM', Material: 'High-strength steel', Length: '≈3.4 m' }, explode: [0.3, 0.25, -1.4] }, n1Shaft);
    const n2Shaft = b.group(b.mesh(G.latheX([[0.12, -0.66], [0.135, -0.66], [0.135, 1.16], [0.12, 1.16], [0.12, -0.66]], 32), S('#7a8088', 0.9, 0.35, { double: true })));
    b.part('N2 Shaft (high-pressure)', { info: 'Short, hollow, fast shaft linking the HP turbine to the HP compressor. The starter turns this spool to start the engine, and the accessory gearbox is driven from its front end.', specs: { Spool: 'N2: HPC + HPT', Speed: '≈15 000 RPM', Type: 'Hollow, concentric with N1' }, explode: [0.3, 0.6, -1.4] }, n2Shaft);
    b.part('Forward Sump: No.1 + No.2 Bearings', { info: 'The fan shaft rides on a ball bearing (No.1, takes the fan\'s forward pull) and a roller bearing (No.2, takes radial load). They sit in a sealed oil sump: pressurised oil jets in, scavenge pumps suck it back out, and air seals stop it leaking into the engine.', specs: { 'No.1': 'Ball (thrust)', 'No.2': 'Roller (radial)', Lubrication: 'Jet oil, scavenged', Seals: 'Labyrinth + carbon' }, explode: [-1.4, -0.5, -1.4] },
      b.mesh(bearing(0.058, 0.12, 0.04, -1.28, 'ball'), steel), b.mesh(bearing(0.058, 0.12, 0.04, -1.05, 'roller'), steel),
      b.mesh(shell([[0.135, -1.32], [0.14, -1.0], [0.22, -0.86], [0.3, -0.75]], 0.008, 40), glassy(0.45, '#9aa4ad')));
    b.part('No.3 Thrust Bearing (HP)', { info: 'Big ball bearing that holds the HP spool in place against the huge rearward thrust of the compressor and turbine. It sits right next to the gearbox drive gear.', specs: { Type: 'Ball (thrust)', Spool: 'N2', Location: 'Fan frame hub' }, explode: [-0.8, -0.5, -1.4] },
      b.mesh(bearing(0.135, 0.2, 0.045, -0.6, 'ball'), steel), b.mesh(shell([[0.21, -0.6], [0.27, -0.66], [0.3, -0.72]], 0.008, 40), glassy(0.45, '#9aa4ad')));
    b.part('No.4 Intershaft Bearing', { info: 'A roller bearing between the two shafts: its inner race turns with N1 and its outer race with N2, so it spins at the difference of their speeds. It supports the back of the HP spool without needing a frame in the hottest part of the engine.', specs: { Type: 'Roller, intershaft', Races: 'Inner on N1, outer on N2' }, explode: [0.2, -0.5, -1.4] },
      b.mesh(bearing(0.058, 0.12, 0.035, 1.17, 'roller'), steel));
    b.part('No.5 Bearing (aft sump)', { info: 'Roller bearing at the back of the N1 shaft, held by the turbine rear frame inside its own sealed oil sump.', specs: { Type: 'Roller', Spool: 'N1', Housing: 'Turbine rear frame' }, explode: [0.8, -0.5, -1.4] },
      b.mesh(bearing(0.058, 0.12, 0.04, 1.84, 'roller'), steel));

    // ================================================================= ACCESSORY DRIVE
    const bevel = G.deform(G.gear(0.16, 40, 0.035, 0.016, 0.135), v => { const k = 1 - (v.x + 0.0175) / 0.035 * 0.18; v.y *= k; v.z *= k; });
    const pinion = G.gear(0.04, 12, 0.03, 0.012, 0.012).rotateZ(Math.PI / 2);
    const rds = b.mesh(G.cyl(0.016, 0.016, 0.86, 12), steel, [-0.66, -0.66, 0]);
    const igbGear = b.mesh(bevel, steel, [-0.64, 0, 0]);
    b.part('Inlet Gearbox + Radial Drive Shaft', { info: 'A bevel gear on the front of the N2 shaft drives a radial shaft straight down through a fan-frame strut. A transfer gearbox at the bottom turns the drive 90° into a horizontal shaft to the accessory gearbox. In reverse, the starter spins the engine through this same path.', specs: { 'Driven by': 'N2 spool', Gears: 'Spiral bevel', Path: 'IGB → radial shaft → TGB → AGB' }, explode: [-0.2, -1.4, 1.2] },
      igbGear, b.mesh(pinion, steel, [-0.66, -0.2, 0]), rds,
      b.mesh(G.rbox(0.09, 0.07, 0.09, 0.012), glassy(0.55, '#9aa4ad'), [-0.66, -1.12, 0]),
      b.mesh(AX(G.cyl(0.016, 0.016, 0.74, 12)).translate(-1.03, -1.13, 0), steel));
    const agbGears = [];
    const agb = b.part('Accessory Gearbox (AGB)', { info: 'Curved aluminium gearbox bolted under the fan case. A train of spur gears splits the drive to every accessory, each turning at its own speed. Inside it is constantly sprayed with oil.', specs: { Mount: 'Fan case, 6 o\'clock', Housing: 'Cast aluminium', Gears: '13-gear train', Drives: 'Starter, IDG, fuel, oil, hydraulic pumps' }, explode: [-0.4, -1.5, 1.4] },
      b.mesh(G.latheX([[1.065, -1.55], [1.235, -1.55], [1.235, -1.4], [1.065, -1.4], [1.065, -1.55]], 32, (90 - 48) * D, 96 * D), glassy(0.35, '#a8b0b8')));
    for (let k = 0; k < 13; k++) { const g = b.mesh(G.gear(0.068, 18, 0.05), steel, at(-1.475, 1.15, 132 + k * 8)); g.userData.dir = k % 2 ? -1 : 1; agbGears.push(g); agb.obj.add(g); }
    const acc = (deg, L) => at(-1.4 + L / 2, 1.15, deg);
    const startFan = b.mesh(G.airfoils(14, 0.012, 0.045, { chord: [0.02, 0.02], thick: 0.1, stagger: [0.8, 0.9], camber: 0.1, S: 1, M: 4 }), ti, acc(140, 0.06));
    b.part('Air Turbine Starter', { info: 'A small air turbine. Compressed air from the APU or another engine spins it at ~60 000 RPM and, through the gearbox, cranks the N2 spool up to ~25 % before fuel and ignition are switched on. A clutch disengages it once the engine is running.', specs: { Power: 'Compressed air (APU bleed)', Speed: '≈60 000 RPM', 'Cuts out': '≈50 % N2' }, explode: [-1.3, -1.7, 1.7] },
      b.mesh(AX(G.cyl(0.055, 0.05, 0.16, 20)), alu, acc(140, 0.16)), startFan,
      b.mesh(G.tor(0.05, 0.016, 8, 24).rotateY(Math.PI / 2), alu, [-1.3, ...polar(1.15, 140)]),
      b.mesh(pipe([[-1.3, 1.2, 140], [-1.2, 1.24, 140], [-0.9, 1.24, 146]], 0.02), hose));
    b.part('Fuel Pump + HMU', { info: 'A gear pump boosts fuel to ~100 bar. The hydromechanical unit, commanded by the FADEC, meters exactly how much goes to the nozzles and also powers the variable-vane and bleed-valve actuators with fuel pressure. Fuel cools the engine oil on the way.', specs: { Pressure: '≈100 bar', Metering: 'Torque-motor servo valve', 'Commanded by': 'FADEC' }, explode: [-0.6, -1.8, 1.9] },
      b.mesh(AX(G.cyl(0.05, 0.05, 0.12, 18)), alu, acc(154, 0.12)),
      b.mesh(G.rbox(0.13, 0.065, 0.075, 0.01), alu, at(-1.22, 1.15, 154), [154 * D, 0, 0]),
      b.mesh(pipe([[-1.16, 1.15, 154], [-0.9, 1.12, 168], [-0.66, 1.1, 180]], 0.009), brass));
    const idgFins = Array.from({ length: 5 }, (_, i) => G.xf(G.tor(0.072, 0.004, 4, 24).rotateY(Math.PI / 2), { p: [-1.33 + i * 0.05, 0, 0] }));
    b.part('Integrated Drive Generator', { info: 'Generates the aircraft\'s main electrical power. Engine speed varies widely, but the IDG\'s hydraulic constant-speed drive keeps the generator at exactly 24 000 RPM, producing steady 115 V, 400 Hz AC.', specs: { Output: '90 kVA, 115 V AC, 400 Hz', Drive: 'Hydromechanical constant-speed', Speed: '24 000 RPM (constant)' }, explode: [0.2, -1.9, 2.0] },
      b.mesh(G.merge([AX(G.cyl(0.07, 0.065, 0.3, 24)), ...idgFins]), alu, acc(167, 0.3)),
      b.mesh(G.rbox(0.08, 0.04, 0.06, 0.008), alu, at(-1.2, 1.215, 167), [167 * D, 0, 0]));
    b.part('Lube + Scavenge Pump', { info: 'One pressure element sends oil to every bearing and gear; several scavenge elements suck the used oil back out of the sumps and gearbox, through a filter and chip detectors that catch metal particles from a failing bearing.', specs: { Elements: '1 supply + 5 scavenge', Filter: 'Disposable, with bypass', Monitors: 'Magnetic chip detectors' }, explode: [1.0, -1.8, 1.9] },
      b.mesh(AX(G.cyl(0.045, 0.045, 0.15, 18)), alu, acc(193, 0.15)),
      b.mesh(G.cyl(0.028, 0.028, 0.09, 14), S('#8c6d3f', 0.5, 0.5), at(-1.3, 1.17, 199), [199 * D, 0, 0]));
    b.part('Hydraulic Pump', { info: 'Engine-driven pump that pressurises one of the aircraft\'s hydraulic systems to ~3000 psi for the flight controls, landing gear and brakes.', specs: { Pressure: '≈3 000 psi (207 bar)', Type: 'Variable-displacement piston', Feeds: 'Flight controls, gear, brakes' }, explode: [1.8, -1.7, 1.7] },
      b.mesh(AX(G.cyl(0.045, 0.04, 0.14, 18)), alu, acc(206, 0.14)),
      b.mesh(pipe([[-1.27, 1.17, 206], [-1.1, 1.2, 212], [-0.8, 1.2, 214]], 0.01), hose));
    b.part('Oil Tank', { info: 'Holds the engine\'s oil, about 20 litres. A sight glass lets mechanics check the level, and a de-aerator separates the air churned into the oil.', specs: { Capacity: '≈20 L', Oil: 'Synthetic turbine oil', Checked: 'Sight glass, remote sensor' }, explode: [2.4, -2.2, 2.6] },
      b.mesh(G.latheX([[1.075, -1.18], [1.22, -1.18], [1.22, -0.78], [1.075, -0.78], [1.075, -1.18]], 12, (225 - 90) * D, 26 * D), S('#b6bcc3', 0.7, 0.4)),
      b.mesh(G.cyl(0.02, 0.02, 0.01, 16), MAT.glass, at(-0.98, 1.222, 238), [238 * D, 0, 0]));
    b.part('FADEC (engine computer)', { info: 'Full Authority Digital Engine Control: a dual-channel computer that runs the engine by itself. It reads dozens of sensors and commands fuel flow, variable vanes, bleed valves and clearance control thousands of times a second. It has its own alternator, so it keeps working even if the aircraft loses power.', specs: { Channels: '2 (A + B), auto switch-over', Power: 'Dedicated alternator', Controls: 'Fuel, VSV, VBV, ACC, start' }, explode: [3.2, -2.4, 1.0] },
      b.mesh(G.rbox(0.24, 0.07, 0.16, 0.012), S('#5d6670', 0.6, 0.45), at(-1.05, 1.13, 115), [115 * D, 0, 0]),
      ...[-1.13, -0.97].map(x => b.mesh(G.cyl(0.016, 0.016, 0.03, 12), brass, at(x, 1.18, 115), [115 * D, 0, 0])));

    // ================================================================= CORE COWLS, REVERSER, MOUNTS
    const coreHalf = ps => shell([[0.61, -0.55], [0.645, -0.3], [0.675, 0.2], [0.69, 0.8], [0.69, 1.4], [0.665, 1.86]], 0.012, 48, ps, Math.PI);
    b.part('Core Cowl (left)', { info: 'Smooth inner wall of the bypass duct, wrapped around the core. Behind it is a fire zone full of pipes and wiring, protected by fire-detection loops and fire-extinguisher outlets.', specs: { Material: 'Composite / titanium', Zone: 'Fire zone with detectors' }, explode: [0.6, -0.2, 2.2] }, b.mesh(coreHalf(-Math.PI / 2), glassy(0.22, '#d9dee3')));
    b.part('Core Cowl (right)', { info: 'Right half of the core cowl. Both halves open on hinges at the top for core access.', specs: { Material: 'Composite / titanium', Opens: 'Hinged at top' }, explode: [0.6, -0.2, -2.2] }, b.mesh(coreHalf(Math.PI / 2), glassy(0.22, '#d9dee3')));
    b.part('Reverser Cascades', { info: 'A ring of curved grid vanes normally hidden inside the reverser. When the sleeve slides back, bypass air blocked by the doors pours out through these cascades and is turned forward.', specs: { Type: 'Cascade grid', Material: 'Composite', Turns: 'Bypass air ≈45° forward' }, explode: [1.6, 2.6, 0] },
      b.mesh(G.airfoils(64, 1.035, 1.235, { chord: [0.2, 0.2], thick: 0.04, stagger: [0, 0], camber: 0, S: 1, M: 4, x: -0.4, tip: false }), S('#8c939b', 0.5, 0.5, { hg: 0.2, edgeAngle: 50, double: true })),
      ...[-0.47, -0.4, -0.33].map(x => b.mesh(G.latheX([[1.035, x + 0.02], [1.235, x - 0.02]], 64), S('#8c939b', 0.5, 0.5, { hg: 0.2, double: true, noEdges: true }))));
    const sleeve = b.group(
      b.mesh(G.latheX([[1.28, -0.55], [1.25, -0.2], [1.14, 0.25], [0.95, 0.6], [0.9, 0.58], [0.95, 0.25], [1.0, -0.2], [1.02, -0.55], [1.28, -0.55]], 72), S('#e4e8ec', 0.3, 0.45, { double: true, opacity: 0.5, edgeAngle: 40 })));
    const doors = [];
    for (let i = 0; i < 10; i++) { const d = i * 36 + 18, g = new THREE.Group(); g.position.set(-0.22, ...polar(0.995, d)); g.rotation.set(d * D, 0, 0); g.add(b.mesh(G.box(0.3, 0.012, 0.56).translate(0.15, -0.006, 0), S('#aab1b8', 0.6, 0.4, { double: true }))); sleeve.add(g); doors.push({ g, d }); }
    b.part('Thrust Reverser Sleeve + Blocker Doors', { info: 'On landing the whole sleeve slides back on tracks. Ten blocker doors swing down into the bypass duct and force the fan air out through the cascades, turning it forward to brake the aircraft, saving brakes on wet or icy runways. It is the most powerful part of the nacelle to watch: try the Reverser button.', specs: { Type: 'Cascade, translating sleeve', 'Blocker doors': '10', Actuators: 'Hydraulic / electric', 'Reverse thrust': '≈30 % of forward' }, explode: [2.4, 2.6, 0] }, sleeve);
    b.part('Engine Mounts', { info: 'The engine hangs from the wing pylon by just two mounts: the forward mount on the fan frame and the aft mount on the turbine rear frame. Thrust links carry the push into the aircraft, and every mount has a fail-safe backup path.', specs: { Forward: 'Fan frame, takes vertical + side loads', Aft: 'Turbine rear frame, + engine torque', 'Thrust links': '2, fail-safe' }, explode: [0, 3.4, 0] },
      b.mesh(G.rbox(0.14, 0.16, 0.22, 0.015), tiDark, [-0.67, 1.12, 0]), b.mesh(G.rbox(0.16, 0.1, 0.24, 0.015), nickel, [1.83, 0.69, 0]),
      ...[-0.06, 0.06].map(z => b.mesh(G.tube([[-0.6, 1.08, z], [0.0, 0.85, z * 2], [0.5, 0.72, z * 2]], 0.014, 24, 8), steel)));

    // ================================================================= AIRFLOW + SIMULATION
    const N = 1100, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), alpha = new Float32Array(N);
    const pts = new THREE.Points(new THREE.BufferGeometry(), pointsMaterial(5));
    pts.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3)); pts.geometry.setAttribute('color', new THREE.BufferAttribute(col, 3)); pts.geometry.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
    pts.frustumCulled = false; b.addFx(pts);
    const P_ = Array.from({ length: N }, (_, i) => ({ x: -2.3 - Math.random() * 1.5, a: Math.random() * TAU, core: i % 7 === 0, r: Math.random(), ej: 0 }));
    const cCold = new THREE.Color('#5ef2ff'), cHot = new THREE.Color('#ff7a1a'), cRev = new THREE.Color('#b78cff'), c = new THREE.Color();
    const coreR = (x, f) => x < -1.15 ? 0.32 + f * 0.22 : x < -0.55 ? map(x, -1.15, -0.55, 0.32, 0.29) + f * map(x, -1.15, -0.55, 0.22, 0.16)
      : x < 0.27 ? hHub(x) + f * (hTip(x) - hHub(x)) : x < 0.85 ? 0.34 + f * 0.11 : x < 1.15 ? 0.345 + f * 0.11 : x < 1.9 ? lHub(x) + f * (lTip(x) - lHub(x)) : 0.33 + f * 0.25 + (x - 1.9) * 0.04;

    const P = { n1: 70, run: 1, rev: 0 };
    const st = { n1: 0, n2: 0, egt: 20, rev: 0 }; const hN = new Hist(), hE = new Hist();
    return {
      params: P,
      controls: [
        { key: 'run', type: 'button', label: 'Shutdown', labelFn: P => P.run ? 'Fuel cut-off' : 'Start engine', onClick: (P, app) => { P.run = P.run ? 0 : 1; app.ui.toast(P.run ? 'Starter engaged · N2 spooling' : 'Fuel cut-off'); app.sfx.whoosh(); } },
        { key: 'rev', type: 'button', label: 'Reverser', labelFn: P => P.rev ? 'Stow reverser' : 'Deploy reverser', onClick: (P, app) => { P.rev = P.rev ? 0 : 1; app.ui.toast(P.rev ? 'Reverser deploying · sleeve translating aft' : 'Reverser stowing'); app.sfx.whoosh(); } },
        { key: 'n1', label: 'Thrust lever (N1 target)', min: 21, max: 104, unit: '%' },
      ],
      update(dt, t, P) {
        // two-spool dynamics: N2 leads, N1 lags (spool-up ≈ 5–8 s like real engines)
        const tgt = P.run ? P.n1 : 0;
        const n2t = P.run ? map(tgt, 21, 104, 62, 102) : 0;
        st.n2 = approach(st.n2, n2t, st.n2 < n2t ? 1.8 : 2.5, dt);
        const n1t = P.run && st.n2 > 55 ? map(st.n2, 62, 102, 21, 104) : 0;
        st.n1 = approach(st.n1, n1t, st.n1 < n1t ? 2.6 : 3.0, dt);
        st.rev = approach(st.rev, P.rev, 3.2, dt);                                              // ≈2 s deploy, like the real one
        const lit = P.run && st.n2 > 25;
        const egtT = lit ? 380 + st.n2 * 4.6 + Math.max(0, st.n2 - st.n1 * 0.95) * 6 : 20 + st.n2 * 1.5;
        st.egt = approach(st.egt, egtT, 1.6, dt);
        const w1 = st.n1 / 100 * 5000 / 60 * TAU * 0.035, w2 = st.n2 / 100 * 15000 / 60 * TAU * 0.02;
        for (const o of [fan, spinner, boost, lpt, n1Shaft]) o.rotation.x += w1 * dt;
        for (const o of [hpc, hpt, n2Shaft, igbGear]) o.rotation.x += w2 * dt;
        rds.rotation.y += w2 * 2.2 * dt; startFan.rotation.x += w2 * 3 * dt;
        for (const g of agbGears) g.rotation.x += g.userData.dir * w2 * 1.6 * dt;
        // thrust reverser: sleeve slides aft, then blocker doors swing into the duct
        sleeve.position.x = sleeve.userData.basePos.x + st.rev * 0.32;
        const dk = clamp((st.rev - 0.35) / 0.65, 0, 1); for (const { g, d } of doors) g.rotation.set(d * D, 0, -dk * 1.15);
        const burn = lit ? clamp((st.egt - 300) / 600, 0, 1) : 0;
        flame.material.setGlow(0.1 + burn * 1.3, heat(0.55 + burn * 0.4));
        exGlow.material.uniforms.uPower.value = burn * 0.7; exGlow.scale.y = 0.01 + burn * 1.6;
        // particles: bypass stream (cool), core stream heats after the combustor, reversed air leaves through the cascades
        const speed = 0.4 + st.n1 / 100 * 3.2;
        for (let i = 0; i < N; i++) {
          const p = P_[i];
          if (p.ej) { p.ej += speed * dt; p.x -= speed * dt * 0.55; if (p.ej > 1.1) { p.ej = 0; p.x = -2.3 - Math.random() * 0.6; p.a = Math.random() * TAU; } }
          else { p.x += speed * dt * (p.core ? 0.8 : 1); if (p.x > 3.6) { p.x = -2.3 - Math.random() * 0.6; p.a = Math.random() * TAU; } }
          if (!p.core && !p.ej && dk > 0.6 && p.x > -0.42 && p.x < -0.3) p.ej = 1e-3;
          let r;
          if (p.ej) r = 1.05 + p.ej * 0.9;
          else if (p.x < -1.25) r = (p.core ? 0.32 : 0.6) + p.r * (p.core ? 0.2 : 0.36);
          else if (p.core) r = coreR(p.x, p.r);
          else r = p.x < 0.6 ? map(p.x, -1.25, 0.6, 0.63, 0.7) + p.r * map(p.x, -1.25, 0.6, 0.35, 0.2) : 0.7 + p.r * 0.22;
          pos[i * 3] = p.x; pos[i * 3 + 1] = Math.cos(p.a) * r; pos[i * 3 + 2] = Math.sin(p.a) * r;
          const h = p.core ? clamp((p.x - 0.42) / 0.5, 0, 1) * burn * (p.x > 1.2 ? 0.6 : 1) : 0;
          c.copy(cCold).lerp(p.ej ? cRev : cHot, p.ej ? 1 : h); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
          alpha[i] = (0.06 + st.n1 / 100 * 0.32) * (p.ej ? clamp(1.1 - p.ej, 0, 1) : p.x < -2.0 ? clamp((p.x + 2.3) / 0.3, 0, 1) : p.x > 3.2 ? clamp((3.6 - p.x) / 0.4, 0, 1) : 1);
        }
        pts.geometry.attributes.position.needsUpdate = pts.geometry.attributes.color.needsUpdate = pts.geometry.attributes.alpha.needsUpdate = true;
        pts.material.uniforms.uSize.value = innerHeight * 0.005;
        hN.push(st.n1, dt); hE.push(st.egt, dt);
      },
      readouts: () => {
        const fwd = Math.pow(st.n1 / 100, 2.2) * 150, thrust = fwd * (1 - st.rev * 1.3);
        return [
          { label: 'N1 (fan)', value: `${st.n1.toFixed(1)} %` }, { label: 'N2 (core)', value: `${st.n2.toFixed(1)} %` },
          { label: 'EGT', value: `${Math.round(st.egt)} °C`, level: st.egt > 950 ? 'crit' : st.egt > 880 ? 'warn' : '' },
          { label: st.rev > 0.5 ? 'Reverse thrust' : 'Thrust', value: `${Math.round(Math.abs(thrust))} kN`, level: st.rev > 0.05 && st.rev < 0.95 ? 'warn' : '' },
          { label: 'Fuel flow', value: `${Math.round(Math.pow(st.n1 / 100, 2) * 5200 + (st.n2 > 25 ? 300 : 0))} kg/h` },
          { label: 'Fan speed', value: `${Math.round(st.n1 / 100 * 5000)} RPM` },
        ];
      },
      graph(g, w, h) { hN.draw(g, w, h, 0, 110, '#5ef2ff'); hE.draw(g, w, h, 0, 1000, '#ff9b3d'); legend(g, [['N1 %', '#5ef2ff'], ['EGT °C', '#ff9b3d']]); },
    };
  },
};
