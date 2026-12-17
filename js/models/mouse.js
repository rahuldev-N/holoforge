import * as THREE from 'three';
import { G, MAT, S } from '../builder.js';
import { plumeMaterial } from '../materials.js';
import { Hist, approach, clamp, legend } from './util.js';

export default {
  id: 'mouse', name: 'Wireless Gaming Mouse', category: 'Peripherals', view: [0.55, 0.6], scale: 1.0,
  blurb: 'Shell, micro-switches, scroll encoder, optical sensor and LED. Clicks, wheel and sensor frames animate live.',
  icon: '<path d="M32 6c-12 0-18 9-18 22v10c0 12 7 20 18 20s18-8 18-20V28c0-13-6-22-18-22z"/><path d="M32 6v16M14 26h36"/><rect x="29" y="12" width="6" height="8" rx="3"/>',
  build(b) {
    const ell = (r, sx, sy, sz, ps, pl, ts, tl) => G.sph(r, 48, 24, ps, pl, ts, tl).scale(sx, sy, sz);
    // shell: top half of an ellipsoid, rear 60% (buttons cover the front)
    b.part('Top Shell', { info: 'Ergonomic shell moulded in lightweight PBT. Its curvature supports a palm grip; internal ribs keep it stiff at only 1.2 mm wall thickness.', specs: { Material: 'PBT, matte coat', Wall: '1.2 mm', Weight: '19 g' }, explode: [0, 6, 1.5] },
      b.mesh(ell(1, 3.2, 2.1, 6.0, 0, Math.PI * 2, 0, Math.PI / 2).rotateY(0), S('#1d2025', 0.1, 0.45, { double: true }), [0, 1.0, 0.6]));
    const btnL = b.mesh(ell(1.02, 3.2, 2.1, 6.0, Math.PI * 1.5 + 0.03, 0.75, 0.14, 1.0), S('#262a30', 0.1, 0.4, { double: true }), [0, 1.0, 0.6]);
    const btnR = b.mesh(ell(1.02, 3.2, 2.1, 6.0, Math.PI * 1.5 - 0.78, 0.75, 0.14, 1.0), S('#262a30', 0.1, 0.4, { double: true }), [0, 1.0, 0.6]);
    b.part('Left Button', { info: 'Hinged click plate that presses an optical micro-switch underneath. Pre-tensioned so there is no gap between plate and switch.', specs: { Travel: '0.6 mm', Force: '≈70 gf', Rated: '100 M clicks' }, explode: [-2.2, 5, -2] }, btnL);
    b.part('Right Button', { info: 'Mirror of the left click plate with its own micro-switch.', specs: { Travel: '0.6 mm', Force: '≈70 gf' }, explode: [2.2, 5, -2] }, btnR);
    const wheel = b.group(b.mesh(G.cyl(0.62, 0.62, 0.42, 28).rotateZ(Math.PI / 2), MAT.rubber), b.mesh(G.merge(Array.from({ length: 18 }, (_, i) => G.xf(G.box(0.44, 0.08, 0.08), { p: [0, Math.cos(i / 18 * 6.283) * 0.64, Math.sin(i / 18 * 6.283) * 0.64] }))), MAT.rubber));
    wheel.position.set(0, 2.45, -2.6);
    b.part('Scroll Wheel + Encoder', { info: 'Rubber-tyred wheel on an axle that turns a 24-step mechanical encoder. Each detent sends one scroll step.', specs: { Steps: '24 / turn', Encoder: 'Mechanical, 2-channel', Tilt: 'none' }, explode: [0, 8.5, -3] },
      wheel, b.mesh(G.box(0.5, 0.6, 0.6), S('#e2e5ea', 0.2, 0.5), [0.5, 1.9, -2.6]));
    b.part('Side Buttons', { info: 'Forward/back thumb buttons on their own switches, mapped to browser navigation by default.', specs: { Count: '2', Switch: 'Tactile dome' }, explode: [-5, 1, 0] },
      b.mesh(G.rbox(0.25, 0.5, 1.4, 0.12), MAT.plastic, [-3.15, 1.6, -0.2]), b.mesh(G.rbox(0.25, 0.5, 1.4, 0.12), MAT.plastic, [-3.15, 1.6, 1.4]));
    b.part('Main PCB + MCU', { info: 'Main board with a 32-bit microcontroller and a 2.4 GHz radio. It reads the sensor 8000 times a second and reports up to 4000 times a second.', specs: { MCU: '32-bit ARM', Radio: '2.4 GHz proprietary', Polling: 'up to 4 kHz' }, explode: [0, 3, 0] },
      b.mesh(G.box(4.8, 0.12, 8.6), MAT.pcb, [0, 0.85, 0.3]), b.mesh(G.box(0.9, 0.12, 0.9), MAT.chip, [1.1, 0.97, 1.6]), b.mesh(G.box(0.6, 0.1, 1.0), MAT.chip, [-1.2, 0.96, 2.8]),
      b.mesh(G.box(1.2, 0.05, 0.25), MAT.gold, [0, 0.93, 4.2]));
    b.part('Optical Micro-Switches', { info: 'Light-gate switches: clicking breaks an infrared beam instead of closing metal contacts, so there is no contact bounce and no debounce delay.', specs: { Type: 'Optical', Latency: '≈0.2 ms', Debounce: 'none needed' }, explode: [0, 4.2, -2.5] },
      b.mesh(G.box(0.8, 0.55, 1.1), S('#e9edf2', 0.1, 0.4), [-1.2, 1.2, -2.6]), b.mesh(G.box(0.8, 0.55, 1.1), S('#e9edf2', 0.1, 0.4), [1.2, 1.2, -2.6]));
    const ledM = b.glow(G.box(0.25, 0.2, 0.25), '#ff2a2a', 2, [0.55, 0.45, -0.4]);
    b.part('Optical Sensor', { info: 'A tiny camera photographs the surface thousands of times per second. A DSP compares frames to work out motion, lit by an LED at a grazing angle.', specs: { Resolution: 'up to 26 000 DPI', Frames: '≈20 000 fps', Speed: '650 IPS', Accel: '50 G' }, explode: [0, -1.5, 3] },
      b.mesh(G.box(1.0, 0.45, 1.0), MAT.chip, [0, 0.55, 0]), ledM);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.5, 0.55, 24, 1, true), plumeMaterial('#ff9999', '#ff2a2a', { diamonds: 0 })); beam.position.set(0, 0.05, 0); beam.rotation.x = Math.PI;
    b.part('Lens', { info: 'Acrylic light-pipe and imaging lens. It bends the LED light onto the surface and focuses the surface texture onto the sensor.', specs: { Material: 'Optical acrylic', 'Lift-off distance': '1–2 mm' }, explode: [0, -4, 3] },
      b.mesh(G.cyl(0.45, 0.45, 0.25, 32), MAT.glass, [0, 0.2, 0]));
    b.addFx(beam);
    b.part('Battery', { info: 'Li-ion pouch cell. Wireless 2.4 GHz plus low-power sensor modes give around 90 hours per charge.', specs: { Capacity: '500 mAh', Life: '≈90 h', Charge: 'USB-C' }, explode: [4.5, 2, 2] },
      b.mesh(G.rbox(2.3, 0.5, 3.0, 0.15), S('#3b6fd6', 0.2, 0.5), [0, 1.25, 3.0]));
    b.part('Bottom Shell', { info: 'Base plate holding the sensor window, power switch and the PCB mounting bosses.', specs: { Material: 'PBT', Window: 'Sensor aperture' }, explode: [0, -3.5, 0] },
      b.mesh(G.cyl(1, 1, 0.6, 48).scale(3.15, 1, 5.9), S('#17191c', 0.1, 0.5), [0, 0.3, 0.6]));
    b.part('PTFE Skates', { info: 'Virgin PTFE feet give a low, consistent glide. Rounded edges stop them catching on cloth pads.', specs: { Material: '100% PTFE', Thickness: '0.8 mm' }, explode: [0, -6, 0] },
      b.mesh(G.box(3.4, 0.06, 0.7), S('#f2f2f2', 0, 0.3), [0, -0.03, -3.9]), b.mesh(G.box(3.4, 0.06, 0.7), S('#f2f2f2', 0, 0.3), [0, -0.03, 5.0]));

    const P = { dpi: 1600, speed: 40, cps: 4 };
    const st = { clickL: 0, clickR: 0, nextClick: 0, scroll: 0, ips: 0 }; const hM = new Hist();
    return {
      params: P,
      controls: [
        { key: 'dpi', label: 'Sensor DPI', min: 400, max: 26000, step: 100, unit: '' },
        { key: 'speed', label: 'Hand movement', min: 0, max: 100, unit: '%' },
        { key: 'cps', label: 'Clicks / s', min: 0, max: 12, unit: '' },
      ],
      update(dt, t, P, app) {
        st.nextClick -= dt;
        if (P.cps > 0 && st.nextClick <= 0) { if (Math.random() < 0.75) st.clickL = 1; else st.clickR = 1; st.nextClick = 1 / P.cps * (0.6 + Math.random() * 0.8); app?.sfx.key(1); }
        st.clickL = Math.max(0, st.clickL - dt * 14); st.clickR = Math.max(0, st.clickR - dt * 14);
        btnL.rotation.x = -st.clickL * 0.03; btnR.rotation.x = -st.clickR * 0.03;
        st.scroll += dt * (P.speed / 100) * 4 * Math.sin(t * 0.7); wheel.rotation.x = st.scroll;
        const mv = P.speed / 100 * (0.6 + 0.4 * Math.sin(t * 1.7)) * Math.abs(Math.sin(t * 0.9));
        st.ips = approach(st.ips, mv * 120, 0.2, dt);
        const flick = 1.2 + 1.8 * (0.5 + 0.5 * Math.sin(t * 90));
        ledM.material.setGlow(flick); beam.material.uniforms.uPower.value = 0.25 + mv * 0.5;
        hM.push(st.ips * P.dpi / 1000, dt);
      },
      readouts: (P) => [
        { label: 'Tracking speed', value: `${st.ips.toFixed(0)} IPS` },
        { label: 'Counts / s', value: `${Math.round(st.ips * P.dpi).toLocaleString()}` },
        { label: 'Polling rate', value: '4000 Hz' },
        { label: 'Sensor frames', value: '20 000 fps' },
        { label: 'Click latency', value: '0.2 ms' },
        { label: 'Battery', value: '87 %' },
      ],
      graph(g, w, h) { hM.draw(g, w, h, 0, 200, '#5ef2ff'); legend(g, [['Counts ×1000 / s', '#5ef2ff']]); },
    };
  },
};
