// Ties perception -> rig -> cloth -> renderer together.
import { Tracker } from './tracker.js';
import { Renderer } from './renderer.js';
import { GarmentMesh, computeRig } from './rig.js';
import { buildGarment, garmentFromImage, COLLECTION } from './garments.js';
import { SIZES, LENGTHS } from './layout.js';

export class TryOn {
  constructor(canvas, { lite = false, delegate = 'GPU', maxSide = 512 } = {}) {
    this.canvas = canvas;
    this.renderer = new Renderer(canvas);
    this.tracker = new Tracker({ lite, delegate, maxSide });
    this.mesh = new GarmentMesh();
    this.renderer.setMesh(this.mesh);
    this.size = 'M';
    this.length = 'Regular';
    this.mirror = false;
    this.show = 1;
    this.split = { on: false, x: 0.5, side: 1 };
    this.debug = 0;
    this.reveal = 2;
    this.revealStart = 0;
    this.garment = null;
    this.built = null;
    this.rig = null;
    this.lastLandmarks = null;
    this.stats = { fps: 0, ms: 0 };
    this._fpsT = performance.now();
    this._fpsN = 0;
  }

  async init(onProgress) {
    await this.tracker.init(onProgress);
  }

  get fit() {
    return { ease: SIZES[this.size], hemT: LENGTHS[this.length] };
  }

  // spec: an entry of COLLECTION, or { image: HTMLImageElement, name }
  setGarment(spec, { animate = true } = {}) {
    this.garment = spec;
    this.rebuild();
    if (animate) { this.revealStart = performance.now(); this.reveal = -0.1; }
  }

  rebuild() {
    if (!this.garment) return;
    const fit = this.fit;
    this.built = this.garment.image ? garmentFromImage(this.garment.image, fit) : buildGarment(this.garment, fit);
    this.renderer.setGarment(this.built);
  }

  setFit({ size, length }) {
    if (size) this.size = size;
    if (length) this.length = length;
    this.rebuild();
  }

  // Process + draw one frame. timeMs must increase monotonically.
  step(source, timeMs = performance.now()) {
    const t0 = performance.now();
    if (this._lastT != null && (timeMs < this._lastT - 1 || timeMs - this._lastT > 400)) this.mesh.reset();
    this._lastT = timeMs;
    // A playing video can advance while we analyse it: freeze this frame so the
    // tracker and the renderer see exactly the same pixels (no lag halo).
    if (source instanceof HTMLVideoElement && !source.paused) {
      const W = source.videoWidth, H = source.videoHeight;
      if (!W || !H) return this.rig;
      if (!this.frame) { this.frame = document.createElement('canvas'); this.fctx = this.frame.getContext('2d', { alpha: false }); }
      if (this.frame.width !== W || this.frame.height !== H) { this.frame.width = W; this.frame.height = H; }
      this.fctx.drawImage(source, 0, 0, W, H);
      source = this.frame;
    }
    const { landmarks, mask, light } = this.tracker.process(source, timeMs);
    this.lastLandmarks = landmarks;
    const rig = landmarks ? computeRig(landmarks, this.fit) : null;
    this.rig = rig;
    if (rig) {
      this.mesh.update(rig, { mirror: this.mirror, sleeveEnd: this.built?.sleeveEnd ?? 1, ease: this.fit.ease }, timeMs / 1000);
    } else {
      this.mesh.reset();
    }
    if (this.reveal < 1.5) {
      this.reveal = -0.1 + (performance.now() - this.revealStart) / 900;
    }
    this.renderer.render(source, mask, rig, {
      show: this.show,
      reveal: this.reveal,
      split: this.split,
      light,
      debug: this.debug,
      ease: this.fit.ease,
    });
    const dt = performance.now() - t0;
    this.stats.ms = this.stats.ms * 0.9 + dt * 0.1;
    this._fpsN++;
    const now = performance.now();
    if (now - this._fpsT > 1000) {
      this.stats.fps = (this._fpsN * 1000) / (now - this._fpsT);
      this._fpsN = 0; this._fpsT = now;
    }
    return rig;
  }
}

export { COLLECTION };
