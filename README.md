<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.png">
  <img src="docs/logo-light.png" width="200" alt="HoloForge logo: a hand pinching the corner of a holographic cube above a projector base">
</picture>

# HoloForge

**Grab, pull apart and inspect 3D holograms with your bare hands, right in your browser.**

A small *just-for-fun* beginner project: webcam + hand tracking + three.js.
Use it as a starting point and build your own thing on top. 🛠️

### [▶ Try the live demo](https://rahuldev-n.github.io/holoforge/)

![License: MIT](https://img.shields.io/badge/license-MIT-5ef2ff?style=flat-square)
![No build step](https://img.shields.io/badge/build%20step-none-5ef2ff?style=flat-square)
![three.js](https://img.shields.io/badge/three.js-r170-ff9b3d?style=flat-square)
![MediaPipe](https://img.shields.io/badge/MediaPipe-hand%20tracking-ff9b3d?style=flat-square)
![Beginner friendly](https://img.shields.io/badge/beginner-friendly-3dff9b?style=flat-square)

<img src="docs/screenshots/explode.gif" width="400" alt="A holographic graphics card exploding into its parts and snapping back together">

</div>

----

## What is this?

Pick an object and your webcam feed becomes a holographic workbench. The object floats in front of you and you work it with your hands: pinch a part to grab it, pull it out, throw it, turn it in your fingers, pull it close to inspect it, and spread both palms to explode the whole thing. Every object runs a small live simulation.

> **Heads-up:** this is a hobby project made for fun and learning, not a polished product. The models are simplified approximations, not real engineering CAD. The code is plain HTML + JavaScript with **no framework and no build step**, so it's easy to read, change and remix. Fork it and make it yours!

**Built-in objects:** Human anatomy · Graphics card · Turbofan jet engine · Rocket engine · Arc reactor (sci-fi fan concept) · Mechanical keyboard · Membrane keyboard · NVMe SSD · Wireless mouse. You can also **drop in your own `.glb` / `.gltf` 3D model**.

Everything (three.js, MediaPipe, the hand model) is bundled in this repo and runs locally. Camera frames never leave your device.

## Screenshots

| | |
|---|---|
| ![Grabbing a jet engine part with a pinch](docs/screenshots/hero-jet-grab.jpg) **Pinch to grab:** a hand pulls the fan cowl off a jet engine | ![Object picker](docs/screenshots/launcher.jpg) **Pick an object**, or import your own 3D model |
| ![Exploded graphics card](docs/screenshots/gpu-exploded.jpg) **Exploded view:** graphics card with live clocks and temps | ![Exploded mechanical keyboard](docs/screenshots/mechkb-exploded.jpg) **Mechanical keyboard** teardown with switch physics |
| ![Human anatomy hologram](docs/screenshots/anatomy.jpg) **Human anatomy** with a beating heart and live ECG | ![Arc reactor hologram](docs/screenshots/reactor.jpg) **Arc reactor** (sci-fi fan concept) |
| ![Rocket engine in solid mode](docs/screenshots/rocket-solid.jpg) **Solid mode:** rocket engine | ![Exploded wireless mouse in solid mode](docs/screenshots/mouse-exploded-solid.jpg) **Wireless mouse** pulled apart |

<sub>The screenshots were taken in mouse mode, so the background is the dark grid. With your camera on, your room shows behind the hologram.</sub>

## Quick start

1. **Just want to play?** Open the **[live demo](https://rahuldev-n.github.io/holoforge/)** in Chrome or Edge on a laptop with a webcam, pick an object, and allow the camera.
2. **Want to hack on it?** Clone this repo and serve the folder (steps below). Edit any file and refresh. That's the whole workflow.

---

## Run it (30 seconds)

The camera only works over `http://localhost` or `https://`, so serve the folder rather than double-clicking `index.html`.

With Python (macOS/Linux, or Windows with Python installed):

```bash
git clone https://github.com/rahuldev-N/holoforge.git
```

```bash
cd holoforge
```

```bash
python3 -m http.server 8080
```

Or with Node:

```bash
npx serve -l 8080 .
```

Then open **http://localhost:8080** in Chrome or Edge (best) or Safari 17+, pick an object and allow the camera.

Useful URL flags: `?object=gpu` opens an object directly (ids: `anatomy gpu jet rocket reactor mechkb keyboard ssd mouse`), and `?nocam` starts in mouse/touch mode.

**Phones, tablets and other people:** browsers only grant the camera on HTTPS. Drop the folder onto any static host with HTTPS (Netlify Drop, Vercel, Cloudflare Pages, GitHub Pages). No server code is needed.

---

## Gestures

| Gesture | Action |
|---|---|
| **Pinch** (thumb + index) on a part | Grab it. Move your hand to carry it, **twist your wrist to rotate it**, push or pull towards the camera for depth. |
| Release gently / with a flick | Place it where it is / throw it with momentum. Drop it near its slot and it snaps home. |
| **Pinch empty space** and drag | Spin the whole hologram, with inertia. |
| **Pinch with both hands** | Scale, rotate and move the hologram, as on a headset. |
| **Two open palms, spread apart** | Disassemble (exploded view); bring them together to close it. Continuous, not a toggle. |
| **Thumb + middle finger** on a part | Inspect: the part flies to you enlarged, auto-rotates, and shows full specs. Pinch-drag turns it. Repeat to send it back. |
| **Hold a fist** (0.65 s) | Reassemble everything. A charge ring shows the progress. |
| **Hold a peace sign** (0.8 s) | Pause or resume the simulation. |
| **Pinch any button or slider** | All on-screen controls work hands-free. |

Mouse/touch: drag a part to move it, use the wheel while dragging for depth, Shift-drag to turn it, drag empty space to rotate, wheel to scale, right-drag to move, double-click to inspect, two fingers to scale and rotate. Keys: `E` explode, `R` reassemble, `Space` pause, `H` holo/solid, `B` glow, `O` occlusion, `F` mirror camera, `G` show ghost hand, `M` sound, `0` reset view, `Esc` exit inspect.

**Hand occlusion** (button or `O`): your real hand hides the hologram wherever it's *in front* of it, and the hologram covers your hand when you reach *behind* it. Modes: **Precise** (skin-accurate edges, default on GPU), **Shape** (fast, default on CPU), **Off**. Press `G` to see the invisible "ghost hand" for debugging.

**Cutaway** slider: a view-aligned slicing plane sweeps through the object so you can see inside without taking it apart.

---

## How the hand tracking stays smooth (the technical core)

Pipeline per frame, in `js/tracker.js` and `js/interaction.js`:

1. **Detection**: MediaPipe HandLandmarker (GPU delegate, CPU fallback) runs once per *new* camera frame, for 2 hands, returning 21 image-space and 21 metric (world) landmarks per hand.
2. **One-Euro filtering**, vector form: one speed estimate per joint keeps x/y/z coherent. Heavy smoothing when still (no jitter), near-zero lag when moving fast.
3. **Inter-frame prediction**: the camera gives about 30 Hz while the display runs at 60–120 Hz. Between camera frames each joint is dead-reckoned forward (capped at 50 ms), which removes the 30 Hz "staircase", then a 16 ms follow filter gives sub-pixel continuity.
4. **Metric depth from one webcam**: distance = focal length × real bone length ÷ bone length in pixels, using the *least foreshortened* of five palm segments, so tilting your hand does not make it "jump" backwards. The virtual camera FOV is matched to the webcam so hand and hologram share one metric space.
5. **Pinch detection on metric 3D landmarks** (thumb–tip distance ÷ palm length): scale- and distance-invariant, with **hysteresis** (on < 0.30, off > 0.46) and a 2-frame debounce. A fist can never register as a pinch.
6. **Palm-anchored dragging**: fingertips drift as a pinch closes. Once pinched, motion follows the palm centroid instead, so a grabbed part doesn't twitch on grab or release.
7. **Grace period**: a hand that vanishes for under 260 ms keeps its identity and its grip, so a brief tracking dropout never drops your part.
8. **Throw velocity** comes from 45–260 ms *before* release, ignoring the frames where fingers unclench (otherwise every release becomes an accidental throw).
9. **Forgiving picking**: a precise raycast, with a fallback to the nearest projected part within a tolerance radius.
10. **Hold gestures** (fist, peace) need a sustained, debounced pose plus a visible charge ring, so normal hand movement doesn't trigger them.

### Hand occlusion (`js/occlusion.js`)

1. **Ghost hand in true 3D**: each hand becomes an invisible mesh (a capsule per bone, a sphere per joint, a palm plate) placed at its metric position. Each joint gets its own depth (palm depth + MediaPipe's per-joint relative z), so a hand tilted towards the camera occludes correctly along its length.
2. **Depth-only rendering**: the ghost hand writes the depth buffer but no colour. The GPU hides any hologram pixel behind it and keeps any pixel in front, so occlusion is physically correct, not a 2D mask pasted on top.
3. **Skin-accurate edges** (Precise mode): a thin *core* (62% finger width) always occludes; a fat *shell* (145%) occludes only where MediaPipe's multiclass segmentation says **skin** (not face, hair or clothes). Edges therefore follow your real finger silhouette, even with your hand in front of your own body or face, and a stale mask can never cut off a fingertip.
4. **Cheap**: segmentation runs on a 320 px copy of the frame, every 2nd–3rd camera frame, only while a hand is visible.
5. **Performance guard**: if segmentation averages over 28 ms it switches to a 250 KB person model; if that's still slow, to Shape mode. Smoothness always wins over edge quality.

Measured in a deterministic 60 fps / 30 Hz test harness: the part stays **0.4 px (mean) / 5.8 px (max)** behind the hand during an 800 px/s sweep; a still hand with realistic landmark noise jitters about **1.2 px** with **zero** pinch-state flicker.

Tuning knobs live at the top of `js/tracker.js` (`TUNE`): pinch thresholds, follow time, prediction lead, assumed webcam FOV. If depth feels too fast or slow, change `depthGain` in `js/interaction.js`.

---

## Import your own model (GLB / glTF)

Drop a `.glb` file anywhere in the app, on the launcher or mid-scene, or click **Import a 3D model**. For a `.gltf`, select or drop the `.gltf` **together with** its `.bin` and texture files. You can also link one directly: `index.html?glb=models/engine.glb` (any same-origin or CORS-enabled URL).

What happens automatically (`js/importer.js`):

| Step | What it does |
|---|---|
| **Decode** | Draco, Meshopt and KTX2/Basis compression, embedded or external textures. Everything runs locally, and the file is never uploaded anywhere. |
| **Part detection** | CAD assemblies are split at the deepest level of the node tree that gives 2–40 grabbable parts. Flat files with hundreds of loose meshes are grouped into 28 spatial clusters. A single merged mesh is split into its physically separate pieces (welded union-find). Rigged characters are kept whole so the skeleton keeps working. |
| **Names** | Names come from the file's node, its parent or its material. Generic exporter names ("body instance 0", "Material #3") are replaced by a shape description (Rod, Plate, Disc, Block). |
| **Explode** | Three layouts: radial, along the long axis, or stacked. Distances are auto-limited to stay on screen. |
| **Animations** | glTF clips (wheels, hinges, skinned characters) play live, with clip and speed controls. Parts stay grabbable while they animate. |
| **Real size** | glTF is metres by spec, but CAD exporters often write millimetres or centimetres unscaled. HoloForge guesses the unit from the size and lets you override it. **Show at real size (1:1)** puts the model in front of you at true scale. |
| **Speed** | Meshes over 3 000 vertices get a BVH (three-mesh-bvh), so hover and grab stay instant on million-triangle models. Glow gain drops automatically on dense files so the hologram doesn't white out. |
| **Solid mode** | Uses the file's own PBR materials and textures with Khronos PBR Neutral tone mapping, so colours look the way the author intended. |
| **Recents** | The last 6 `.glb` imports (up to 80 MB each) are kept in this browser's IndexedDB, never uploaded. Remove them with the × on their card. |

**Where to get models.** The Khronos [glTF-Sample-Assets](https://github.com/KhronosGroup/glTF-Sample-Assets) repo (check each model's licence), Sketchfab's downloadable models (pick the glTF format and check the licence), or your own CAD exported to glTF. Onshape, Fusion 360, Blender and FreeCAD can all export glTF. STEP/IGES files need converting to `.glb` first, for example Blender with a STEP add-on, FreeCAD, or CAD Assistant.

Limits: one model at a time. Parts are what the file says they are: a model exported as one fused mesh can only be split where its pieces don't physically touch. Skinned and morph-target meshes get no edge outlines. Morph-target animation is supported in the shader but has not been tested against a real file yet.

---

## Project layout

```
index.html            app shell + HUD
css/style.css         holographic UI
js/main.js            app core: camera, loop, actions
js/tracker.js         MediaPipe → filtering → features → gestures
js/interaction.js     grab / throw / rotate / two-hand / palms / inspect / UI pinch
js/stage.js           renderer, AR camera, video backdrop + contrast dimming, bloom, projector base
js/materials.js       hologram shader (fresnel, scanlines, sweep), solid PBR, glow, plume, particles
js/builder.js         procedural model toolkit + auto-normalising part system
js/overlay.js         hand skeleton, pinch reticles, charge meters
js/occlusion.js       depth-aware hand occlusion (ghost hand + skin segmentation)
js/importer.js        GLB/glTF import: decode, part detection, explode layout, animations, recents
js/models/*.js        the nine objects + their simulations
vendor/               three.js r170 (+ GLTF/Draco/KTX2/Meshopt loaders), three-mesh-bvh 0.8.3, MediaPipe tasks-vision 0.10.18 (local copies)
models/hand_landmarker.task   MediaPipe hand model (float16)
models/selfie_multiclass_256x256.tflite   skin segmentation (Precise occlusion)
models/selfie_segmenter.tflite            person segmentation (fallback)
```

### Add your own object

Create `js/models/myobject.js` and register it in `js/models/index.js`:

```js
import { G, MAT, S } from '../builder.js';
export default {
  id: 'drone', name: 'Drone', category: 'Robotics', blurb: '…', icon: '<circle cx="32" cy="32" r="20"/>',
  build(b) {
    const rotor = b.group(b.mesh(G.blades(2, 0.1, 1.2, 0.2, 0.03, 0.3), MAT.plastic));
    b.part('Rotor', { info: 'What it does…', specs: { RPM: '9000' }, explode: [0, 2, 0] }, rotor);
    // …more parts…
    return { params: { rpm: 50 }, controls: [{ key: 'rpm', label: 'Throttle', min: 0, max: 100, unit: '%' }],
             update(dt, t, P) { rotor.rotation.x += P.rpm * dt; }, readouts: () => [], graph: null };
  },
};
```

Parts are auto-centred, auto-scaled and get both hologram and solid materials; explode distances are auto-limited to stay on screen.

---

## Honest limitations

- **It is AR on a screen, not a light-field hologram.** It looks like the object is in your room on the display. True mid-air holograms need special hardware.
- **Occlusion depth comes from one camera**, so the in-front/behind switch can flicker if your hand sits within about 1–2 cm of a hologram surface. Gloves or long sleeves defeat the skin model; Precise mode then behaves like Shape mode.
- **Depth is estimated from one camera.** It's metric and stable (about ±5 mm noise), but absolute distance assumes an average hand size, so very large or small hands feel slightly faster or slower in depth.
- **Models are procedural educational approximations**, not CAD-accurate teardowns. The arc reactor and its physics are fictional, and "Arc Reactor" / Iron Man are Marvel trademarks: rename it before any commercial use.
- **Hands look swapped?** Some webcam drivers already flip the picture, and a browser can't detect that. Press **Mirror** (F) once; the choice is remembered for that camera.
- **Performance depends on the GPU.** On weak laptops turn **Glow off** (B). Hand tracking runs at about 30 Hz on typical integrated GPUs.

## Roadmap ideas

Native STEP import (OpenCascade WASM) · AI part labelling for unnamed CAD parts · WebXR mode for Quest / Vision Pro passthrough · voice commands ("explode the turbine") · multiplayer shared sessions · guided lessons and quizzes per object.

---

## Build your own on top of it

Some fun directions if you want a project:
- **New objects:** a drone, a car engine, the solar system, a heart valve, a Lego set. One file each.
- **New gestures:** swipe to switch objects, or a "thumbs up" to save a view.
- **Learning mode:** quizzes per part ("which part compresses the air?").
- **Headsets:** WebXR for Quest / Vision Pro passthrough.
- **Your own CAD:** export from Fusion 360 / Onshape / Blender as `.glb` and drop it in.

If you build something with it, open an issue and show it off. That would make my day. 😄

## ☕ Support the project

HoloForge is free and always will be. If it made you smile or helped you learn, a small tip keeps me building more fun stuff. Totally optional, and a ⭐ star on the repo helps a lot too!

<table>
<tr>
<td align="center" width="260">
<img src="docs/donate-usdt-bep20.png" width="220" alt="QR code for USDT donations on BNB Smart Chain (BEP20)">
</td>
<td>

**USDT (Tether)**

**Network:** BNB Smart Chain **(BEP20)** only

**Address:**
```
0x642408a19981659d84ccb6d12ed6558be85beb16
```

⚠️ **Please read before sending:**
- Send **USDT on BEP20 (BSC) only.** Other coins, other networks (TRC20, ERC20…) or NFTs sent here will be **lost forever**.
- Always **copy-paste** the full address or scan the QR. Never type it by hand, and never copy it from your wallet's transaction history (scammers plant look-alike addresses there).
- Crypto payments can't be reversed. Double-check before you confirm.

</td>
</tr>
</table>

## Contributing

Beginners welcome! See [CONTRIBUTING.md](CONTRIBUTING.md). Small PRs and "this didn't work on my webcam" issues are both very helpful.

## License

HoloForge's code is [MIT](LICENSE): use it, change it, ship it, no permission needed. Bundled libraries (three.js, MediaPipe, three-mesh-bvh) keep their own licences; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

