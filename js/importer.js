// HoloForge — GLB / glTF import: load → detect parts → hologram-ready model definition
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from '../vendor/bvh/three-mesh-bvh.module.js';
import { HOLO_CYAN } from './materials.js';

// BVH-accelerated raycasting: hover/grab stays instant on 1M-triangle CAD models
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

const MAX_PARTS = 40;
const LIB = new URL('../vendor/three/addons/libs/', import.meta.url).href;
let draco, ktx2;

function loader(renderer, manager) {
  const l = new GLTFLoader(manager);
  draco = draco || new DRACOLoader().setDecoderPath(LIB + 'draco/gltf/');
  if (!ktx2) { ktx2 = new KTX2Loader().setTranscoderPath(LIB + 'basis/'); try { ktx2.detectSupport(renderer); } catch (e) { console.warn(e); } }
  l.setDRACOLoader(draco); l.setKTX2Loader(ktx2); l.setMeshoptDecoder(MeshoptDecoder);
  return l;
}
const fmtBytes = b => b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB';
const fmtLen = m => m >= 1 ? m.toFixed(2) + ' m' : m >= 0.01 ? (m * 100).toFixed(1) + ' cm' : (m * 1000).toFixed(1) + ' mm';
const title = n => n.replace(/\.(glb|gltf)$/i, '').replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Imported model';
const GENERIC = /^(body|bodies|instance|material|mat|mesh|node|object|obj|group|part|primitive|default|solid|component|comp|untitled|scene|root|shape|geometry|geom|brep|surface|item|model|polysurface|cube|cylinder|sphere|plane|\s|#|\d)*$/i;
const nice = n => { const p = pretty(n).replace(/\binstance\s*\d*\b/ig, '').replace(/\s+/g, ' ').trim(); return p && !GENERIC.test(p) ? p : ''; };
// name a part from its shape when the file gives nothing useful
const shapeName = v => { const d = [v.x, v.y, v.z].sort((a, b) => b - a); return d[0] > 3.2 * d[1] ? 'Rod' : d[2] < 0.22 * d[1] ? (d[0] < 1.6 * d[1] ? 'Disc' : 'Plate') : d[0] < 1.4 * d[2] ? 'Block' : 'Component'; };
const pretty = n => (n || '').replace(/_?\d{2,}$/, '').replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ').trim();

// ---------------------------------------------------------------- loading
export async function loadFiles(files, renderer, onProgress = () => {}) {
  files = [...files];
  const main = files.find(f => /\.glb$/i.test(f.name)) || files.find(f => /\.gltf$/i.test(f.name));
  if (!main) throw new Error('Drop a .glb or .gltf file (with its .bin and textures for .gltf).');
  onProgress(`Reading ${main.name}…`, 0.2);
  let gltf;
  if (/\.glb$/i.test(main.name)) {
    const buf = await main.arrayBuffer();
    onProgress('Decoding model…', 0.5);
    gltf = await new Promise((res, rej) => loader(renderer).parse(buf, '', res, rej));
    return { gltf, meta: { file: main.name, bytes: buf.byteLength, buf } };
  }
  // .gltf + side files: serve every dropped file from a blob URL by its file name
  const urls = new Map(files.map(f => [f.name, URL.createObjectURL(f)]));
  const mgr = new THREE.LoadingManager();
  const ours = new Set(urls.values()), byLower = new Map(files.map(f => [f.name.toLowerCase(), urls.get(f.name)]));
  // side files resolve relative to the .gltf's blob URL (blob:…/textures/a.png): match them back by file name
  mgr.setURLModifier(u => { if (ours.has(u) || u.startsWith('data:')) return u; let base = u.split('/').pop().split(/[?#]/)[0]; try { base = decodeURIComponent(base); } catch (e) { /* keep raw */ } return urls.get(base) || byLower.get(base.toLowerCase()) || u; });
  onProgress('Decoding model…', 0.5);
  try { gltf = await loader(renderer, mgr).loadAsync(urls.get(main.name)); }
  catch (e) { const m = /Failed to load buffer "([^"]+)"/.exec(String(e?.message)); if (m) throw new Error(`Missing “${decodeURIComponent(m[1])}”. Select or drop it together with the .gltf.`); throw e; }
  finally { setTimeout(() => urls.forEach(u => URL.revokeObjectURL(u)), 5000); }
  return { gltf, meta: { file: main.name, bytes: files.reduce((a, f) => a + f.size, 0) } };
}
export async function loadUrl(url, renderer, onProgress = () => {}) {
  onProgress('Downloading model…', 0.2);
  const gltf = await loader(renderer).loadAsync(url, e => e.total && onProgress('Downloading model…', 0.2 + 0.6 * e.loaded / e.total));
  return { gltf, meta: { file: decodeURIComponent(url.split('/').pop().split('?')[0]), bytes: 0 } };
}

// ---------------------------------------------------------------- part detection
const isPrimitiveGroup = n => n && n.type === 'Group' && n.children.length > 1 && n.children.every(c => c.isMesh);
const identity = o => o.position.lengthSq() < 1e-12 && Math.abs(o.quaternion.w) > 1 - 1e-9 && Math.abs(o.scale.x - 1) + Math.abs(o.scale.y - 1) + Math.abs(o.scale.z - 1) < 1e-6;

function analyse(gltf) {
  const root = gltf.scene; root.updateMatrixWorld(true);
  const animated = new Set();
  for (const clip of gltf.animations) for (const tr of clip.tracks) { const n = THREE.PropertyBinding.parseTrackName(tr.name).nodeName; const o = root.getObjectByName(n); if (o) animated.add(o); }
  const meshes = []; let skinned = false;
  root.traverse(o => { if (o.isMesh && o.visible) { meshes.push(o); if (o.isSkinnedMesh) skinned = true; } });
  const ancestors = o => { const a = []; let p = o.parent; while (p && p !== root) { a.unshift(p); p = p.parent; } return a; };
  // never cut an animated node away from what moves it: lift to the topmost animated ancestor
  const lift = o => { const chain = [...ancestors(o), o]; const top = chain.find(n => animated.has(n)); return top || o; };
  if (!meshes.length) throw new Error('This file has no visible meshes.');
  if (skinned) return { units: [root], skinned, strategy: 'rigged character (kept whole)' };

  // logical units: a mesh, or the group of primitives a multi-material glTF mesh became
  let units = [...new Set(meshes.map(m => lift(isPrimitiveGroup(m.parent) && m.parent !== root && m.parent.children.every(identity) ? m.parent : m)))];
  let strategy = 'one part per object';
  if (units.length > MAX_PARTS) {
    // walk the assembly tree to the deepest level that still gives ≤ MAX_PARTS sub-assemblies
    const depthMax = Math.max(...units.map(u => ancestors(u).length));
    let best = null;
    for (let d = 0; d <= depthMax; d++) {
      const keys = new Set(units.map(u => { const a = [...ancestors(u), u]; return lift(a[Math.min(d, a.length - 1)]); }));
      if (keys.size >= 2 && keys.size <= MAX_PARTS) { best = [...keys]; strategy = `assembly tree, level ${d + 1}`; }
      if (keys.size > MAX_PARTS) break;
    }
    if (best) units = best;
    else { units = cluster(units, 28); strategy = 'spatial clusters (flat file)'; }
  }
  return { units, skinned, strategy, animated };
}

// k-means on object centres for flat files with hundreds of siblings → returns proxy groups
function cluster(units, k) {
  const c = units.map(u => new THREE.Box3().setFromObject(u).getCenter(new THREE.Vector3()));
  const cent = [c[0].clone()];
  while (cent.length < k) { let bi = 0, bd = -1; c.forEach((p, i) => { const d = Math.min(...cent.map(q => q.distanceToSquared(p))); if (d > bd) { bd = d; bi = i; } }); cent.push(c[bi].clone()); }
  let assign = new Array(units.length).fill(0);
  for (let it = 0; it < 10; it++) {
    assign = c.map(p => { let bi = 0, bd = Infinity; cent.forEach((q, i) => { const d = q.distanceToSquared(p); if (d < bd) { bd = d; bi = i; } }); return bi; });
    cent.forEach((q, i) => { const m = c.filter((_, j) => assign[j] === i); if (m.length) q.copy(m.reduce((a, b) => a.add(b), new THREE.Vector3()).divideScalar(m.length)); });
  }
  const groups = [];
  cent.forEach((_, i) => { const members = units.filter((_, j) => assign[j] === i); if (!members.length) return; const g = new THREE.Group(); g.userData.clusterOf = members; g.name = pretty(members[0].name) || `Cluster ${groups.length + 1}`; groups.push(g); });
  return groups;
}

// split one mesh into its physically separate pieces (welded by position, union-find over triangles)
function splitComponents(mesh) {
  const g = mesh.geometry, pos = g.attributes.position, n = pos.count;
  if (n > 600000 || n < 8 || mesh.isSkinnedMesh || g.morphAttributes.position) return null;
  g.computeBoundingBox(); const s = 1 / (g.boundingBox.getSize(new THREE.Vector3()).length() * 1e-5 || 1);
  const canon = new Int32Array(n), keys = new Map(); let next = 0;
  for (let i = 0; i < n; i++) { const k = Math.round(pos.getX(i) * s) + ',' + Math.round(pos.getY(i) * s) + ',' + Math.round(pos.getZ(i) * s); let v = keys.get(k); if (v === undefined) { v = next++; keys.set(k, v); } canon[i] = v; }
  const par = new Int32Array(next).map((_, i) => i);
  const find = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  const idx = g.index ? g.index.array : Uint32Array.from({ length: n }, (_, i) => i), T = idx.length / 3;
  for (let t = 0; t < T; t++) { const a = find(canon[idx[t * 3]]), b = find(canon[idx[t * 3 + 1]]), c = find(canon[idx[t * 3 + 2]]); if (a !== b) par[a] = b; const bb = find(b); if (bb !== c) par[bb] = c; }
  const triComp = new Int32Array(T), counts = new Map();
  for (let t = 0; t < T; t++) { const r = find(canon[idx[t * 3]]); triComp[t] = r; counts.set(r, (counts.get(r) || 0) + 1); }
  if (counts.size < 2) return null;
  const order = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const bucket = new Map(); order.forEach(([r], i) => bucket.set(r, Math.min(i, MAX_PARTS - 1)));
  const nb = Math.min(order.length, MAX_PARTS), lists = Array.from({ length: nb }, () => []);
  for (let t = 0; t < T; t++) lists[bucket.get(triComp[t])].push(t);
  return lists.map((tris, bi) => {
    const remap = new Map(), newIdx = [];
    for (const t of tris) for (let k = 0; k < 3; k++) { const o = idx[t * 3 + k]; let v = remap.get(o); if (v === undefined) { v = remap.size; remap.set(o, v); } newIdx.push(v); }
    const ng = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries(g.attributes)) {
      const arr = new attr.array.constructor(remap.size * attr.itemSize);
      for (const [o, v] of remap) for (let c = 0; c < attr.itemSize; c++) arr[v * attr.itemSize + c] = attr.array[o * attr.itemSize + c];
      ng.setAttribute(name, new THREE.BufferAttribute(arr, attr.itemSize, attr.normalized));
    }
    ng.setIndex(newIdx);
    const m = new THREE.Mesh(ng, mesh.material); m.name = bi === MAX_PARTS - 1 && order.length > MAX_PARTS ? 'Small pieces' : `${pretty(mesh.name) || 'Piece'} ${bi + 1}`;
    mesh.matrixWorld.decompose(m.position, m.quaternion, m.scale);
    return m;
  });
}

// ---------------------------------------------------------------- explode layouts (computed live, switchable)
function fib(i, n) { const y = 1 - (i + 0.5) / n * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996; return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r); }
export function layoutExplode(obj, style) {
  const parts = obj.parts, R = 1 / obj.fit, C = obj.model.position.clone().multiplyScalar(-1 / obj.fit);
  const box = new THREE.Box3(); parts.forEach(p => box.expandByPoint(p.home.p));
  const size = box.getSize(new THREE.Vector3());
  const axis = size.x >= size.y && size.x >= size.z ? new THREE.Vector3(1, 0, 0) : size.y >= size.z ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1);
  const byY = [...parts].sort((a, b) => a.home.p.y - b.home.p.y), n = parts.length;
  parts.forEach((p, i) => {
    const d = p.home.p.clone().sub(C), len = d.length();
    const dir = len > 0.04 * R ? d.clone().divideScalar(len) : fib(i, n);
    let e;
    if (style === 1) { // along the long axis (engines, shafts, guns)
      const t = d.dot(axis) / (R || 1), perp = d.clone().addScaledVector(axis, -d.dot(axis));
      e = axis.clone().multiplyScalar(t * 1.1 * R + (Math.abs(t) < 0.05 ? (i % 2 ? 0.3 : -0.3) * R : 0)).addScaledVector(perp.lengthSq() > 1e-8 ? perp.normalize() : fib(i, n), 0.25 * R);
    } else if (style === 2) { // stacked like an assembly drawing
      const rank = byY.indexOf(p), ty = C.y + (n > 1 ? rank / (n - 1) - 0.5 : 0) * 2.4 * R;
      e = new THREE.Vector3(d.x * 0.35, ty - p.home.p.y, d.z * 0.35);
    } else e = dir.multiplyScalar(R * (0.35 + 0.85 * Math.min(1, len / R)));
    p.explode.copy(e.clampLength(0, 1.3 * R));
  });
}

// ---------------------------------------------------------------- definition consumed by prepareModel
export function makeImportDef(gltf, meta) {
  const info = analyse(gltf);
  let { units } = info;
  // a single solid object: try to break it into its separate pieces
  if (!info.skinned && units.length === 1) {
    const meshes = []; units[0].traverse(o => o.isMesh && meshes.push(o));
    if (meshes.length > 1) { units = meshes; info.strategy = 'one part per material'; }
    else if (meshes.length === 1) { const pieces = splitComponents(meshes[0]); if (pieces) { units = pieces; units.__baked = true; info.strategy = 'separate pieces of one mesh'; } else info.strategy = 'single solid (cannot split)'; }
  }
  let tris = 0, mats = new Set(); gltf.scene.traverse(o => { if (o.isMesh) { tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; [].concat(o.material).forEach(m => mats.add(m)); } });
  const dense = tris > 250000, hg = tris > 400000 ? 0.42 : tris > 90000 ? 0.55 : tris > 30000 ? 0.75 : 1;
  const clips = gltf.animations || [];
  const def = {
    id: 'import', imported: true, name: title(meta.file), category: 'Imported model', view: [0.3, -0.6], scale: 1, wrapParts: true,
    edgeBudget: dense ? 60000 : 250000, meta, strategy: info.strategy,
    build(b) {
      const root = gltf.scene; root.updateMatrixWorld(true);
      // capture parent world transforms before anything is re-parented
      const plan = (units.__baked ? units.map(u => [u, new THREE.Matrix4()]) : units.map(u => [u, u.userData.clusterOf ? null : (u.parent ? u.parent.matrixWorld.clone() : new THREE.Matrix4())]))
        .map(([u, pw]) => u.userData.clusterOf ? [u, u.userData.clusterOf.map(m => [m, m.parent.matrixWorld.clone()])] : [u, [[u, pw]]]);
      units.forEach(u => { if (!u.userData.clusterOf) u.userData.origParent = u.parent; else u.userData.origParent = u.userData.clusterOf[0].parent; });
      const used = new Map();
      plan.forEach(([u, members], i) => {
        const nodes = members.map(([node, parentWorld]) => { const proxy = new THREE.Group(); proxy.name = '__proxy'; parentWorld.decompose(proxy.position, proxy.quaternion, proxy.scale); proxy.add(node); return proxy; });
        let tcount = 0, mat = null, color = new THREE.Color('#9fdfff'), pathNames = [];
        nodes.forEach(n => n.traverse(o => { if (!o.isMesh) return; const m = [].concat(o.material)[0]; mat = mat || m;
          tcount += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
          o.userData.spec = { color: m?.color ? '#' + m.color.getHexString() : '#9fdfff', metal: m?.metalness ?? 0.3, rough: m?.roughness ?? 0.5, orig: m, hg, noEdges: o.isSkinnedMesh };
          if (!o.isSkinnedMesh && !o.geometry.morphAttributes.position && o.geometry.attributes.position.count > 3000) { try { o.geometry.computeBoundsTree(); } catch (e) { /* non-indexable */ } }
        }));
        if (mat?.color) color.copy(mat.color);
        // unique, readable names
        const sz = new THREE.Box3(); nodes.forEach(n => sz.expandByObject(n)); const s = sz.getSize(new THREE.Vector3());
        let anc = ''; for (let a = u.userData.origParent; a && !anc && a !== gltf.scene; a = a.parent) anc = nice(a.name);
        let name = (u === gltf.scene ? title(meta.file) : units.__baked ? '' : nice(u.name)) || anc || (units.__baked ? '' : nice(mat?.name)) || shapeName(s); const k = used.get(name) || 0; used.set(name, k + 1); if (k) name += ` #${k + 1}`;
        const p = b.part(name, {
          info: `Imported from ${meta.file}. ${Math.round(tcount).toLocaleString()} triangles${mat?.name ? `, material “${mat.name}”` : ''}. Grab it, turn it, or inspect it up close.`,
          specs: { Size: `${fmtLen(s.x)} × ${fmtLen(s.y)} × ${fmtLen(s.z)}`, Triangles: Math.round(tcount).toLocaleString(), Material: mat?.name || '—', Source: info.strategy },
          tint: color.getHSL({}).s < 0.08 ? HOLO_CYAN.clone() : color,
        }, ...nodes);
        p.obj.name = '__part_' + i;     // keep animation bindings pointing at the real glTF nodes
      });
      const mixer = clips.length ? new THREE.AnimationMixer(b.model) : null;
      const actions = clips.map(c => mixer.clipAction(c));
      const P = { style: 0, anim: clips.length ? 1 : 0, speed: 100, turn: 0, units: 0 };
      let lastStyle = -1, lastAnim = -1;
      const rawSize = new THREE.Box3().setFromObject(b.model).getSize(new THREE.Vector3()), rawMax = Math.max(rawSize.x, rawSize.y, rawSize.z);
      // glTF is metres by spec, but CAD exporters often write mm/cm unscaled: guess, and let the user override
      const UNIT = [1, 0.01, 0.001], guess = rawMax > 60 ? 2 : rawMax > 12 ? 1 : 0; P.units = guess;
      const sizeOf = () => rawSize.clone().multiplyScalar(UNIT[P.units]);
      return {
        params: P,
        controls: [
          { key: 'style', type: 'select', label: 'Disassembly layout', options: ['Radial', 'Along axis', 'Stacked'] },
          ...(clips.length ? [{ key: 'anim', type: 'select', label: 'Animation', options: ['Off', ...clips.slice(0, 5).map((c, i) => pretty(c.name) || `Clip ${i + 1}`)] }, { key: 'speed', label: 'Animation speed', min: 0, max: 200, unit: '%' }] : []),
          { key: 'turn', type: 'select', label: 'Turntable', options: ['Off', 'On'] },
          { key: 'units', type: 'select', label: 'File units' + (guess ? ' (guessed)' : ''), options: ['Metres', 'Centimetres', 'Millimetres'] },
          { key: 'real', type: 'button', label: 'Show at real size (1:1)', onClick: (P, app) => {
            const s = sizeOf(), r = UNIT[P.units] / app.obj.fit, it = app.interaction;
            it.rootT.scale = r; it.rootT.pos.set(0, 0, -Math.max(0.45, r * 2.2));
            app.ui.toast(`Real size: ${fmtLen(s.x)} × ${fmtLen(s.y)} × ${fmtLen(s.z)}`, 3200);
          } },
        ],
        update(dt, t, P, app) {
          if (P.style !== lastStyle) { lastStyle = P.style; layoutExplode(app.obj, P.style); }
          if (mixer) {
            if (P.anim !== lastAnim) { lastAnim = P.anim; actions.forEach((a, i) => i === P.anim - 1 ? a.reset().play() : a.stop()); }
            mixer.update(dt * P.speed / 100);
          }
          if (P.turn && ![...app.interaction.state.values()].some(s => s.mode === 'rotate' || s.mode === 'dual'))
            app.interaction.rootT.quat.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), dt * 0.35));
        },
        readouts: () => {
          const s = sizeOf();
          return [
            { label: 'Parts', value: `${b.parts.length}` }, { label: 'Triangles', value: Math.round(tris).toLocaleString() },
            { label: 'Real size', value: `${fmtLen(Math.max(s.x, s.y, s.z))} max` }, { label: 'Materials', value: `${mats.size}` },
            { label: 'Animations', value: clips.length ? `${clips.length}` : 'none' }, { label: 'File', value: meta.bytes ? fmtBytes(meta.bytes) : '—' },
          ];
        },
        graph: null,
      };
    },
  };
  return def;
}

// ---------------------------------------------------------------- recent imports (this browser only)
const DB = 'holoforge', STORE = 'imports';
const db = () => new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'name' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction(STORE, mode); const out = fn(t.objectStore(STORE)); t.oncomplete = () => res(out?.result ?? out); t.onerror = () => rej(t.error); }); };
export async function saveRecent(name, buf) {
  try {
    if (!buf || buf.byteLength > 80e6) return;
    await tx('readwrite', s => s.put({ name, size: buf.byteLength, date: Date.now(), buf }));
    const all = await listRecents(); for (const r of all.slice(6)) await deleteRecent(r.name);
  } catch (e) { console.warn('recent save failed', e); }
}
export async function listRecents() {
  try { const all = await tx('readonly', s => s.getAll()); return (all || []).map(({ name, size, date }) => ({ name, size, date })).sort((a, b) => b.date - a.date); }
  catch { return []; }
}
export async function getRecent(name) { const r = await tx('readonly', s => s.get(name)); return r?.buf; }
export async function deleteRecent(name) { try { await tx('readwrite', s => s.delete(name)); } catch (e) { console.warn(e); } }
export { fmtBytes };
