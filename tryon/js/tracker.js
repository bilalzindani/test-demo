// On-device perception: body pose (33 landmarks) + 6-class human parsing
// (background / hair / body-skin / face-skin / clothes / accessories).
// Everything runs locally in the browser via MediaPipe (WASM + WebGL).

const MP_VER = '1.2.3';
const CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VER}`;
const LOCAL = new URL('../vendor/', import.meta.url).href;
const MODEL_CDN = 'https://storage.googleapis.com/mediapipe-models';

const MODELS = {
  poseFull: ['models/pose_landmarker_full.task', `${MODEL_CDN}/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task`],
  poseLite: ['models/pose_landmarker_lite.task', `${MODEL_CDN}/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task`],
  seg: ['models/selfie_multiclass_256x256.tflite', `${MODEL_CDN}/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite`],
};

async function fetchWithProgress(urls, onBytes) {
  let lastErr;
  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      const total = +res.headers.get('content-length') || 0;
      if (!res.body || !res.body.getReader) {
        const buf = new Uint8Array(await res.arrayBuffer());
        onBytes(buf.length, buf.length);
        return buf;
      }
      const reader = res.body.getReader();
      const chunks = [];
      let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        got += value.length;
        onBytes(got, total);
      }
      const out = new Uint8Array(got);
      let o = 0;
      for (const c of chunks) { out.set(c, o); o += c.length; }
      return out;
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

// One-Euro filter: low jitter when still, low lag when moving fast.
class OneEuro {
  constructor(minCutoff = 1.4, beta = 0.012, dCutoff = 1.2) {
    this.minCutoff = minCutoff; this.beta = beta; this.dCutoff = dCutoff;
    this.x = null; this.dx = 0; this.t = 0;
  }
  static alpha(cutoff, dt) { const r = 2 * Math.PI * cutoff * dt; return r / (r + 1); }
  filter(x, t) {
    if (this.x === null) { this.x = x; this.t = t; return x; }
    const dt = Math.max(1e-3, t - this.t);
    this.t = t;
    const dx = (x - this.x) / dt;
    this.dx += OneEuro.alpha(this.dCutoff, dt) * (dx - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += OneEuro.alpha(cutoff, dt) * (x - this.x);
    return this.x;
  }
}

export class Tracker {
  constructor({ maxSide = 512, lite = false, delegate = 'GPU' } = {}) {
    this.maxSide = maxSide;
    this.lite = lite;
    this.delegate = delegate;
    this.small = document.createElement('canvas');
    this.sctx = this.small.getContext('2d', { willReadFrequently: true });
    this.filters = [];
    this.mask = null;
    this.lastTs = -1;
    this.light = [1, 1, 1];
    this.frame = 0;
    this.lost = 0;
  }

  async init(onProgress = () => {}) {
    let mod, wasmBase;
    try {
      mod = await import(LOCAL + 'mediapipe/vision_bundle.mjs');
      const head = await fetch(LOCAL + 'mediapipe/wasm/vision_wasm_internal.wasm', { method: 'HEAD' });
      if (!head.ok) throw new Error('no local wasm');
      wasmBase = LOCAL + 'mediapipe/wasm';
    } catch {
      mod = await import(`${CDN}/vision_bundle.mjs`);
      wasmBase = `${CDN}/wasm`;
    }
    this.mod = mod;
    const progress = { pose: 0, seg: 0 };
    const report = () => onProgress((progress.pose + progress.seg) / 2);
    const [poseBuf, segBuf] = await Promise.all([
      fetchWithProgress(this.lite ? [LOCAL + MODELS.poseLite[0], MODELS.poseLite[1]] : [LOCAL + MODELS.poseFull[0], MODELS.poseFull[1]],
        (g, t) => { progress.pose = t ? g / t : 0.5; report(); }),
      fetchWithProgress([LOCAL + MODELS.seg[0], MODELS.seg[1]], (g, t) => { progress.seg = t ? g / t : 0.5; report(); }),
    ]);
    const fileset = await mod.FilesetResolver.forVisionTasks(wasmBase);
    const make = async (delegate) => {
      const pose = await mod.PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetBuffer: poseBuf, delegate },
        runningMode: 'VIDEO', numPoses: 1,
        minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
        outputSegmentationMasks: false,
      });
      const seg = await mod.ImageSegmenter.createFromOptions(fileset, {
        baseOptions: { modelAssetBuffer: segBuf, delegate },
        runningMode: 'VIDEO', outputConfidenceMasks: true, outputCategoryMask: false,
      });
      return { pose, seg };
    };
    try {
      Object.assign(this, await make(this.delegate));
    } catch (e) {
      console.warn('GPU delegate failed, falling back to CPU', e);
      Object.assign(this, await make('CPU'));
      this.delegate = 'CPU';
    }
    onProgress(1);
  }

  reset() { this.filters = []; this.mask = null; }

  // Returns { landmarks (image px, smoothed) | null, mask: {data,w,h}, light }
  process(source, timeMs) {
    const W = source.videoWidth || source.width, H = source.videoHeight || source.height;
    const k = Math.min(1, this.maxSide / Math.max(W, H));
    const w = Math.round(W * k), h = Math.round(H * k);
    if (this.small.width !== w || this.small.height !== h) {
      this.small.width = w; this.small.height = h;
      this.mask = null;
    }
    this.sctx.drawImage(source, 0, 0, w, h);
    // a jump in time (seek, tab switch, new clip) must not blend old and new frames
    if (this.lastRaw != null && (timeMs < this.lastRaw - 1 || timeMs - this.lastRaw > 400)) {
      this.filters = [];
      if (this.mask) this.mask.fresh = true;
    }
    this.lastRaw = timeMs;
    let ts = Math.round(timeMs);
    if (ts <= this.lastTs) ts = this.lastTs + 1;
    this.lastTs = ts;

    // ---- pose
    const pr = this.pose.detectForVideo(this.small, ts);
    let landmarks = null;
    if (pr.landmarks && pr.landmarks.length) {
      const raw = pr.landmarks[0];
      const t = ts / 1000;
      landmarks = raw.map((p, i) => {
        if (!this.filters[i]) this.filters[i] = { x: new OneEuro(), y: new OneEuro(), v: p.visibility ?? 1 };
        const f = this.filters[i];
        f.v += 0.5 * ((p.visibility ?? 1) - f.v);
        return { x: f.x.filter(p.x * W, t), y: f.y.filter(p.y * H, t), v: f.v };
      });
      this.lost = 0;
    } else if (++this.lost > 6) {
      this.filters = [];
    }

    // ---- human parsing masks
    const sr = this.seg.segmentForVideo(this.small, ts);
    const cm = sr.confidenceMasks;
    const n = w * h;
    if (!this.mask) this.mask = { data: new Uint8ClampedArray(n * 4), acc: new Float32Array(n * 4), w, h, fresh: true };
    const M = this.mask;
    if (cm && cm.length >= 6) {
      const bgA = cm[0].getAsFloat32Array();
      const hair = cm[1].getAsFloat32Array();
      const body = cm[2].getAsFloat32Array();
      const face = cm[3].getAsFloat32Array();
      const cloth = cm[4].getAsFloat32Array();
      const other = cm[5].getAsFloat32Array(); // accessories & held objects (phones, bags, straps)
      // Temporal smoothing against flicker, asymmetric so that nothing lags into
      // a moving hand: occluders (skin, face, hair, held objects) appear at once
      // and clothes vanish at once; only the reverse transitions are smoothed.
      const a = M.fresh ? 1 : 0.62, fast = M.fresh ? 1 : 0.92;
      const acc = M.acc, out = M.data;
      for (let i = 0, o = 0; i < n; i++, o += 4) {
        const c = cloth[i], sk = body[i], fh = Math.min(1, hair[i] + face[i] + other[i]);
        acc[o] += (c < acc[o] ? fast : a) * (c - acc[o]);
        acc[o + 1] += (sk > acc[o + 1] ? fast : a) * (sk - acc[o + 1]);
        acc[o + 2] += (fh > acc[o + 2] ? fast : a) * (fh - acc[o + 2]);
        acc[o + 3] += a * (1 - bgA[i] - acc[o + 3]);
        out[o] = acc[o] * 255 + 0.5;
        out[o + 1] = acc[o + 1] * 255 + 0.5;
        out[o + 2] = acc[o + 2] * 255 + 0.5;
        out[o + 3] = acc[o + 3] * 255 + 0.5;
      }
      M.fresh = false;
    }
    sr.close();

    // ---- scene white balance / exposure estimate (cheap, every 8th frame)
    if (this.frame++ % 8 === 0) {
      const id = this.sctx.getImageData(0, 0, w, h).data;
      let r = 0, g = 0, b = 0, c = 0;
      for (let i = 0; i < id.length; i += 16) { r += id[i]; g += id[i + 1]; b += id[i + 2]; c++; }
      r /= c * 255; g /= c * 255; b /= c * 255;
      const l = 0.2126 * r + 0.7152 * g + 0.0722 * b || 0.5;
      const expo = Math.max(0.8, Math.min(1.04, Math.pow(l / 0.45, 0.3)));
      const tint = [r / l, g / l, b / l].map((v) => 1 + (Math.max(0.8, Math.min(1.25, v)) - 1) * 0.45);
      const target = tint.map((v) => v * expo);
      this.light = this.light.map((v, i) => v + 0.5 * (target[i] - v));
    }
    return { landmarks, mask: M, light: this.light };
  }
}
