// HoloForge — procedural model toolkit
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { holoMaterial, solidMaterial, edgeMaterial, glowMaterial } from './materials.js';

const V = (a) => new THREE.Vector3(...a);
const strip = g => { // make every geometry merge-compatible: indexed, position+normal+uv only
  const ng = g.index ? g : g; for (const k of Object.keys(ng.attributes)) if (!['position', 'normal', 'uv'].includes(k)) ng.deleteAttribute(k);
  if (!ng.attributes.uv) ng.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(ng.attributes.position.count * 2), 2));
  if (!ng.index) { const idx = []; for (let i = 0; i < ng.attributes.position.count; i++) idx.push(i); ng.setIndex(idx); }
  return ng;
};

// ------------------------------------------------------------ geometry helpers
export const G = {
  box: (w, h, d) => new THREE.BoxGeometry(w, h, d),
  rbox: (w, h, d, r = 0.05, s = 3) => new RoundedBoxGeometry(w, h, d, s, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3)),
  cyl: (rt, rb, h, s = 32, open = false) => new THREE.CylinderGeometry(rt, rb, h, s, 1, open),
  sph: (r, ws = 32, hs = 18, ps = 0, pl = Math.PI * 2, ts = 0, tl = Math.PI) => new THREE.SphereGeometry(r, ws, hs, ps, pl, ts, tl),
  tor: (R, r, rs = 12, ts = 48, arc = Math.PI * 2) => new THREE.TorusGeometry(R, r, rs, ts, arc),
  lathe: (pts, seg = 48, ps = 0, pl = Math.PI * 2) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg, ps, pl),
  // lathe around the X axis: pts are [radius, x]
  latheX: (pts, seg = 48, ps = 0, pl = Math.PI * 2) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg, ps, pl).rotateZ(-Math.PI / 2),
  tube: (pts, r, seg = 64, rs = 10, closed = false) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(V), closed), seg, r, rs, closed),
  curve: (pts, closed = false) => new THREE.CatmullRomCurve3(pts.map(V), closed),
  helix: (r, h, turns, wire, seg = 160) => {
    const pts = []; for (let i = 0; i <= seg; i++) { const t = i / seg, a = t * turns * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * r, t * h - h / 2, Math.sin(a) * r)); }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, wire, 6, false);
  },
  ring: (rIn, rOut, h, s = 48) => { // flat annulus with thickness (lathe of a rectangle)
    return new THREE.LatheGeometry([[rIn, -h / 2], [rOut, -h / 2], [rOut, h / 2], [rIn, h / 2], [rIn, -h / 2]].map(p => new THREE.Vector2(p[0], p[1])), s);
  },
  // transform a geometry clone: {p:[..], r:[..], s:[..] or number}
  xf: (geo, { p = [0, 0, 0], r = [0, 0, 0], s = 1 } = {}) => {
    const m = new THREE.Matrix4().compose(V(p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), typeof s === 'number' ? V([s, s, s]) : V(s));
    return geo.clone().applyMatrix4(m);
  },
  merge: (geos) => mergeGeometries(geos.map(g => strip(g.index ? g : g.toNonIndexed ? g : g)), false),
  // ring of n twisted blades around the X axis
  blades: (n, rIn, rOut, chord, thick, pitch, sweep = 0) => {
    const out = [];
    for (let i = 0; i < n; i++) {
      const g = new THREE.BoxGeometry(chord, rOut - rIn, thick, 1, 3, 1);
      const pos = g.attributes.position; // progressive twist along span
      for (let k = 0; k < pos.count; k++) {
        const y = pos.getY(k), t = (y + (rOut - rIn) / 2) / (rOut - rIn); const tw = pitch * (1 - 0.45 * t);
        const x = pos.getX(k), z = pos.getZ(k);
        pos.setXYZ(k, x * Math.cos(tw) - z * Math.sin(tw) + sweep * t, y, x * Math.sin(tw) + z * Math.cos(tw));
      }
      g.computeVertexNormals();
      g.translate(0, (rIn + rOut) / 2, 0); g.rotateX((i / n) * Math.PI * 2);
      out.push(g);
    }
    return mergeGeometries(out.map(strip));
  },
  // radial instances around Y axis
  around: (geo, n, R, { y = 0, face = true, phase = 0 } = {}) => {
    const out = []; for (let i = 0; i < n; i++) { const a = phase + i / n * Math.PI * 2; const g = geo.clone(); if (face) g.rotateY(-a); g.translate(Math.cos(a) * R, y, Math.sin(a) * R); out.push(strip(g)); }
    return mergeGeometries(out);
  },
  deform: (geo, fn) => { const p = geo.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); fn(v); p.setXYZ(i, v.x, v.y, v.z); } geo.computeVertexNormals(); return geo; },
};

// ------------------------------------------------------------ material specs
export const S = (color, metal = 0.3, rough = 0.5, extra = {}) => ({ color, metal, rough, ...extra });
export const MAT = {
  pcb: S('#0d4d2a', 0.2, 0.55), pcbBlack: S('#12161a', 0.25, 0.5), gold: S('#e0b24a', 1, 0.25), copper: S('#c46b3a', 1, 0.28),
  alu: S('#b9c2c9', 0.9, 0.32), steel: S('#8b939b', 0.95, 0.35), darkMetal: S('#2a2f35', 0.8, 0.4), black: S('#16181b', 0.2, 0.45),
  plastic: S('#22262b', 0.05, 0.55), whitePlastic: S('#d9dde2', 0.05, 0.5), chip: S('#1b1d20', 0.3, 0.35), silicon: S('#8fa3b8', 0.9, 0.18),
  rubber: S('#3a3f45', 0, 0.9), glass: S('#bfefff', 0.1, 0.05, { opacity: 0.22 }), solder: S('#c9ced3', 1, 0.3),
};

// ------------------------------------------------------------ builder
export class Builder {
  constructor() { this.model = new THREE.Group(); this.parts = []; this.fx = []; }
  mesh(geo, spec, pos = [0, 0, 0], rot = [0, 0, 0], scale) {
    const m = spec && spec.isMaterial ? new THREE.Mesh(geo, spec) : new THREE.Mesh(geo);
    if (!(spec && spec.isMaterial)) m.userData.spec = spec || MAT.plastic;
    m.position.set(...pos); m.rotation.set(...rot); if (scale) typeof scale === 'number' ? m.scale.setScalar(scale) : m.scale.set(...scale);
    return m;
  }
  inst(geo, spec, matrices) {
    const m = new THREE.InstancedMesh(geo, undefined, matrices.length); m.userData.spec = spec;
    matrices.forEach((mt, i) => m.setMatrixAt(i, mt)); m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere();
    return m;
  }
  group(...children) { const g = new THREE.Group(); children.forEach(c => g.add(c)); return g; }
  glow(geo, color, intensity = 2, pos, rot, opts) { const m = this.mesh(geo, glowMaterial(color, intensity, opts), pos, rot); return m; }
  // a part = named, grabbable assembly
  part(name, { info = '', specs = {}, explode = [0, 0, 0], explodeScale = 1, tint } = {}, ...children) {
    const g = new THREE.Group(); g.name = name; children.flat().forEach(c => g.add(c)); this.model.add(g);
    const p = { name, info, specs, obj: g, explode: V(explode), explodeScale, tint };
    g.userData.part = p; this.parts.push(p); return p;
  }
  // non-interactive effect object (plume, particles)
  addFx(obj, parent) { obj.userData.noPick = true; obj.userData.noBounds = true; obj.traverse(o => { o.userData.noPick = true; o.userData.noBounds = true; }); (parent || this.model).add(obj); this.fx.push(obj); return obj; }
}

// ------------------------------------------------------------ runtime preparation
const edgeCache = new Map();
function boundsOf(obj, box) {
  obj.updateWorldMatrix(true, true);
  obj.traverse(o => {
    if (o.userData.noBounds) return;
    let skip = false; let p = o; while (p) { if (p.userData.noBounds) { skip = true; break; } p = p.parent; }
    if (skip || !o.isMesh) return;
    if (o.isInstancedMesh) { const bs = o.boundingSphere || (o.computeBoundingSphere(), o.boundingSphere); const s = bs.clone().applyMatrix4(o.matrixWorld); box.union(new THREE.Box3().setFromCenterAndSize(s.center, new THREE.Vector3().setScalar(s.radius * 2))); return; }
    o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));
  });
  return box;
}

export function prepareModel(def) {
  const b = new Builder();
  const sim = def.build(b) || {};
  const model = b.model;
  // 1) normalise: centre the model and scale so its bounding radius is 1
  const box = boundsOf(model, new THREE.Box3());
  const center = box.getCenter(new THREE.Vector3()), radius = box.getSize(new THREE.Vector3()).length() / 2;
  const fit = 1 / radius;
  // 2) re-centre every part on its own bounds so grabs/rotations pivot naturally
  for (const p of b.parts) {
    const pb = boundsOf(p.obj, new THREE.Box3());
    if (pb.isEmpty()) pb.setFromCenterAndSize(new THREE.Vector3(), new THREE.Vector3(0.1, 0.1, 0.1));
    const c = pb.getCenter(new THREE.Vector3());
    // world→model-local: model has identity transform at this point
    if (def.wrapParts) { const inner = new THREE.Group(); inner.name = '__offset'; [...p.obj.children].forEach(ch => inner.add(ch)); inner.position.copy(c).negate(); p.obj.add(inner); }
    else p.obj.children.forEach(ch => ch.position.sub(c));
    p.obj.position.add(c);
    p.radius = Math.max(0.02, pb.getSize(new THREE.Vector3()).length() / 2);
    p.home = { p: p.obj.position.clone(), q: p.obj.quaternion.clone(), s: p.obj.scale.clone() };
  }
  const maxE = Math.max(...b.parts.map(p => p.explode.length()), 1e-6);
  const ek = Math.min(1, 1.25 / (maxE * fit)); for (const p of b.parts) p.explode.multiplyScalar(ek);
  model.position.copy(center).multiplyScalar(-fit); model.scale.setScalar(fit);
  // 3) materials (edge overlay only while the line budget lasts: huge CAD imports stay fast)
  let edgeBudget = def.edgeBudget ?? Infinity;
  model.traverse(o => {
    o.userData.basePos = o.position.clone(); o.userData.baseQuat = o.quaternion.clone(); o.userData.baseScale = o.scale.clone();
    if (!o.isMesh || o.userData.noPick && o.material) return;
    if (o.material && o.material.userData?.glow) return;
    if (o.material && !o.userData.spec) return;
    const spec = o.userData.spec;
    let partObj = o; while (partObj && !partObj.userData.part) partObj = partObj.parent;
    const tint = partObj?.userData.part.tint || spec.holo || spec.color;
    const holo = holoMaterial(tint, { gain: spec.hg ?? (spec.opacity && spec.opacity < 0.5 ? 0.55 : 1) });
    const solid = solidMaterial(spec);
    o.userData.holo = holo; o.userData.solid = solid; o.material = holo;
    const deforming = o.isSkinnedMesh || !!o.morphTargetInfluences;
    if (!o.isInstancedMesh && !deforming && o.geometry.attributes.position.count < 30000 && !spec.noEdges && edgeBudget > 0) {
      edgeBudget -= o.geometry.attributes.position.count;
      let eg = edgeCache.get(o.geometry.uuid);
      if (!eg) { eg = new THREE.EdgesGeometry(o.geometry, spec.edgeAngle ?? 30); edgeCache.set(o.geometry.uuid, eg); }
      const line = new THREE.LineSegments(eg, edgeMaterial()); line.userData.noPick = true; line.userData.edge = true; line.raycast = () => {};
      o.add(line); o.userData.edgeLine = line;
    }
  });
  for (const p of b.parts) {
    p.meshes = []; p.obj.traverse(o => { if (o.isMesh && !o.userData.noPick) { p.meshes.push(o); o.userData.partRef = p; } });
    p.mode = 'home'; p.e = 0; p.ek = 3.5 + Math.random() * 4; p.hi = 0; p.dim = 1;
    p.free = null; p.vel = new THREE.Vector3(); p.angVel = new THREE.Vector3();
  }
  return { def, model, parts: b.parts, fx: b.fx, fit, sim };
}
