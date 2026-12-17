// HoloForge — hand detection off the main thread.
// The render loop never waits for the neural network: frames come in as ImageBitmaps,
// landmarks go back as plain arrays. MediaPipe creates its own OffscreenCanvas for the GPU delegate.

// MediaPipe's loader calls importScripts(), which module workers don't support. Provide a
// synchronous equivalent so its wasm glue script can define its globals in this scope.
self.importScripts = (...urls) => {
  for (const u of urls) {
    const x = new XMLHttpRequest(); x.open('GET', String(u), false); x.send();
    if (x.status >= 400 || !x.responseText) throw new Error(`load failed: ${u} (${x.status})`);
    (0, eval)(`${x.responseText}\n//# sourceURL=${u}`);
  }
};

let lmk = null, fileset = null, HL = null, opts = null;
const make = delegate => HL.createFromOptions(fileset, { baseOptions: { modelAssetPath: opts.model, delegate }, runningMode: 'VIDEO', numHands: 2, ...opts.conf });

self.onmessage = async ({ data: m }) => {
  if (m.type === 'init') {
    try {
      const { FilesetResolver, HandLandmarker } = await import(m.bundle);
      fileset = await FilesetResolver.forVisionTasks(m.wasm); HL = HandLandmarker; opts = m;
      let err;
      for (const delegate of m.delegates) {
        try {
          lmk = await make(delegate);
          self.postMessage({ type: 'ready', delegate });
          return;
        } catch (e) { err = e; }
      }
      throw err || new Error('no delegate');
    } catch (e) { self.postMessage({ type: 'error', message: String(e?.message || e) }); }
    return;
  }
  if (m.type === 'delegate') {   // switch engines (the main thread benchmarks GPU vs CPU on this device)
    try { const next = await make(m.delegate); lmk?.close?.(); lmk = next; self.postMessage({ type: 'switched', delegate: m.delegate }); }
    catch (e) { self.postMessage({ type: 'switched', delegate: null, message: String(e?.message || e) }); }
    return;
  }
  if (m.type === 'frame') {
    const t0 = performance.now(); let r = null, error = null;
    try { r = lmk.detectForVideo(m.bitmap, m.ts); } catch (e) { error = String(e?.message || e); }
    m.bitmap.close?.();
    self.postMessage({ type: 'result', ts: m.ts, ms: performance.now() - t0, error,
      landmarks: r?.landmarks || [], worldLandmarks: r?.worldLandmarks || [], handedness: r?.handedness || r?.handednesses || [] });
  }
};
