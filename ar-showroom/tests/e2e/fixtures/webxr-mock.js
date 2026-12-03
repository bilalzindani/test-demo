/*
 * A small WebXR runtime for automated tests: an Android phone in a virtual room.
 *
 * Injected before the app loads (Playwright addInitScript). It replaces navigator.xr with a device
 * that supports 'immersive-ar' with hit-test, anchors, dom-overlay and light-estimation, and draws a
 * fake "camera feed" behind the WebGL canvas: a floor with 50 cm checker tiles and a back wall, seen
 * from the simulated phone pose. Because the feed and the hit tests use the same camera maths as
 * the projection matrix handed to three.js, furniture that is placed at true size must line up with
 * the tiles (a 2.6 m sofa spans 5.2 tiles).
 *
 * Test control: window.__xr
 *   pose            { x, y, z, yaw, pitch } of the phone in the 'local' space (radians, metres)
 *   floorY / wallZ  the room (floor 1.4 m below the start position, wall 4.6 m ahead)
 *   surfacesAfterMs how long the device "scans" before it reports surfaces
 *   lightEstimate   whether a light probe is offered
 *   requests        log of requestSession calls (mode, features, userActivation)
 *   denyCamera      reject requestSession like a refused camera permission
 *   failHitTest     make the session fail while starting
 *   session         the live session, or null
 */
(() => {
  const ctl = {
    pose: { x: 0, y: 0, z: 0, yaw: 0, pitch: -0.38 },
    floorY: -1.4,
    wallZ: -4.6,
    ceilingHeight: 2.6,
    fovY: (68 * Math.PI) / 180,
    surfacesAfterMs: 900,
    lightEstimate: true,
    requests: [],
    session: null,
    frames: 0,
  };
  window.__xr = ctl;

  // ── maths (column-major 4×4, quaternions [x, y, z, w]) ──────────────────────
  const qmul = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
  const poseQuat = (p) => qmul([0, Math.sin(p.yaw / 2), 0, Math.cos(p.yaw / 2)], [Math.sin(p.pitch / 2), 0, 0, Math.cos(p.pitch / 2)]);
  const rotate = (q, v) => {
    const [x, y, z, w] = q;
    const ix = w * v[0] + y * v[2] - z * v[1];
    const iy = w * v[1] + z * v[0] - x * v[2];
    const iz = w * v[2] + x * v[1] - y * v[0];
    const iw = -x * v[0] - y * v[1] - z * v[2];
    return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
  };
  const compose = (p, q) => {
    const [x, y, z, w] = q;
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
    return new Float32Array([1 - (yy + zz), xy + wz, xz - wy, 0, xy - wz, 1 - (xx + zz), yz + wx, 0, xz + wy, yz - wx, 1 - (xx + yy), 0, p[0], p[1], p[2], 1]);
  };
  const normQ = (q) => {
    const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
    return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
  };

  class MockRigidTransform {
    constructor(position = {}, orientation = {}) {
      const p = [position.x ?? 0, position.y ?? 0, position.z ?? 0];
      const q = normQ([orientation.x ?? 0, orientation.y ?? 0, orientation.z ?? 0, orientation.w ?? 1]);
      this.position = new DOMPointReadOnly(p[0], p[1], p[2], 1);
      this.orientation = new DOMPointReadOnly(q[0], q[1], q[2], q[3]);
      this.matrix = compose(p, q);
      this._p = p;
      this._q = q;
    }
    get inverse() {
      const q = [-this._q[0], -this._q[1], -this._q[2], this._q[3]];
      const p = rotate(q, this._p).map((v) => -v);
      return new MockRigidTransform({ x: p[0], y: p[1], z: p[2] }, { x: q[0], y: q[1], z: q[2], w: q[3] });
    }
  }

  const viewerTransform = () => {
    const p = ctl.pose;
    const q = poseQuat(p);
    return new MockRigidTransform({ x: p.x, y: p.y, z: p.z }, { x: q[0], y: q[1], z: q[2], w: q[3] });
  };

  const projection = (aspect, near, far) => {
    const f = 1 / Math.tan(ctl.fovY / 2);
    return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]);
  };

  /** Ray from the phone through normalised screen coords (0,0 = centre) → nearest room surface. */
  function castRay(nx, ny) {
    const p = ctl.pose;
    const q = poseQuat(p);
    const tanV = Math.tan(ctl.fovY / 2);
    const aspect = innerWidth / innerHeight;
    const d = rotate(q, [nx * tanV * aspect, ny * tanV, -1]);
    const o = [p.x, p.y, p.z];
    let best = null;
    const ceil = ctl.floorY + ctl.ceilingHeight;
    if (d[1] < -1e-6) {
      const t = (ctl.floorY - o[1]) / d[1];
      const z = o[2] + d[2] * t;
      if (t > 0 && z > ctl.wallZ) best = { t, kind: 'floor', point: [o[0] + d[0] * t, ctl.floorY, z] };
    }
    if (d[2] < -1e-6) {
      const t = (ctl.wallZ - o[2]) / d[2];
      const y = o[1] + d[1] * t;
      if (t > 0 && y >= ctl.floorY && y <= ceil && (!best || t < best.t)) best = { t, kind: 'wall', point: [o[0] + d[0] * t, y, ctl.wallZ] };
    }
    if (!best && d[1] > 1e-6) {
      const t = (ceil - o[1]) / d[1];
      best = { t, kind: 'ceiling', point: [o[0] + d[0] * t, ceil, o[2] + d[2] * t] };
    }
    return best;
  }
  ctl.castRay = castRay;

  // ── fake camera feed ────────────────────────────────────────────────────────
  let feed = null;
  let feedCtx = null;
  let small = null;
  let smallCtx = null;
  function drawFeed() {
    if (!feed) return;
    const W = Math.ceil(innerWidth / 3);
    const H = Math.ceil(innerHeight / 3);
    if (small.width !== W || small.height !== H) {
      small.width = W;
      small.height = H;
    }
    if (feed.width !== innerWidth || feed.height !== innerHeight) {
      feed.width = innerWidth;
      feed.height = innerHeight;
    }
    const img = smallCtx.createImageData(W, H);
    const data = img.data;
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) {
        const hit = castRay(((i + 0.5) / W) * 2 - 1, 1 - ((j + 0.5) / H) * 2);
        let r = 240, g = 238, b = 234;
        if (hit) {
          const [x, y, z] = hit.point;
          const fog = Math.min(0.45, hit.t / 18);
          if (hit.kind === 'floor') {
            const tile = (Math.floor(x / 0.5) + Math.floor(z / 0.5)) & 1;
            [r, g, b] = tile ? [176, 142, 104] : [196, 164, 124];
            const lx = Math.abs(x / 0.5 - Math.round(x / 0.5)), lz = Math.abs(z / 0.5 - Math.round(z / 0.5));
            if (lx < 0.02 || lz < 0.02) [r, g, b] = [120, 92, 64];
          } else if (hit.kind === 'wall') {
            [r, g, b] = y < ctl.floorY + 0.1 ? [222, 220, 214] : [234, 229, 220];
          }
          r = r * (1 - fog) + 200 * fog;
          g = g * (1 - fog) + 200 * fog;
          b = b * (1 - fog) + 200 * fog;
        }
        const k = (j * W + i) * 4;
        data[k] = r;
        data[k + 1] = g;
        data[k + 2] = b;
        data[k + 3] = 255;
      }
    }
    smallCtx.putImageData(img, 0, 0);
    feedCtx.imageSmoothingEnabled = true;
    feedCtx.drawImage(small, 0, 0, feed.width, feed.height);
  }

  function showFeed(glCanvas) {
    feed = document.createElement('canvas');
    feed.setAttribute('data-testid', 'xr-camera-feed');
    Object.assign(feed.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', zIndex: '997', pointerEvents: 'none' });
    feedCtx = feed.getContext('2d');
    small = document.createElement('canvas');
    smallCtx = small.getContext('2d');
    document.body.appendChild(feed);
    Object.assign(glCanvas.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', zIndex: '998', pointerEvents: 'none' });
    glCanvas.setAttribute('data-testid', 'xr-canvas');
    document.body.appendChild(glCanvas);
  }

  function hideFeed(glCanvas) {
    feed?.remove();
    feed = null;
    glCanvas?.remove();
  }

  // ── WebXR objects ───────────────────────────────────────────────────────────
  class MockSpace extends EventTarget {
    constructor(kind, transform) {
      super();
      this._kind = kind;
      this._transform = transform || null;
    }
    getOffsetReferenceSpace() {
      return this;
    }
  }

  class MockWebGLLayer {
    constructor(session, gl, init = {}) {
      this.framebuffer = null;
      this.framebufferWidth = innerWidth;
      this.framebufferHeight = innerHeight;
      this.antialias = init.antialias ?? true;
      this.ignoreDepthValues = false;
      this.fixedFoveation = 0;
      session._gl = gl;
      showFeed(gl.canvas);
    }
    getViewport() {
      return { x: 0, y: 0, width: this.framebufferWidth, height: this.framebufferHeight };
    }
    static getNativeFramebufferScaleFactor() {
      return 1;
    }
  }

  class MockFrame {
    constructor(session, time) {
      this.session = session;
      this.predictedDisplayTime = time;
      this.trackedAnchors = new Set(session._anchors);
      this._active = true;
    }
    getViewerPose(space) {
      const transform = viewerTransform();
      const near = this.session.renderState.depthNear;
      const far = this.session.renderState.depthFar;
      const view = {
        eye: 'none',
        transform,
        projectionMatrix: projection(innerWidth / innerHeight, near, far),
        recommendedViewportScale: null,
        requestViewportScale() {},
      };
      return { transform, views: [view], emulatedPosition: false, linearVelocity: null, angularVelocity: null, _space: space };
    }
    getPose(space) {
      if (!space) return null;
      if (space._kind === 'viewer') return { transform: viewerTransform(), emulatedPosition: false };
      if (space._kind === 'anchor') return { transform: space._transform, emulatedPosition: false };
      return { transform: new MockRigidTransform(), emulatedPosition: false };
    }
    getHitTestResults(source) {
      if (!source || source._cancelled) return [];
      if (performance.now() - this.session._start < ctl.surfacesAfterMs) return [];
      const hit = castRay(0, 0);
      if (!hit || hit.kind === 'ceiling') return [];
      const [x, y, z] = hit.point;
      // Y axis of the pose = surface normal (floor: up; wall: towards the room, +Z).
      const s = Math.SQRT1_2;
      const orientation = hit.kind === 'floor' ? { x: 0, y: 0, z: 0, w: 1 } : { x: s, y: 0, z: 0, w: s };
      const transform = new MockRigidTransform({ x, y, z }, orientation);
      const session = this.session;
      return [
        {
          getPose: () => ({ transform, emulatedPosition: false }),
          createAnchor: () => session._createAnchor(transform),
        },
      ];
    }
    getLightEstimate() {
      const sh = new Float32Array(27);
      sh[0] = 0.9;
      sh[1] = 0.88;
      sh[2] = 0.84;
      return {
        sphericalHarmonicsCoefficients: sh,
        primaryLightDirection: new DOMPointReadOnly(0.3, 0.9, 0.35, 0),
        primaryLightIntensity: new DOMPointReadOnly(1.6, 1.55, 1.45, 1),
      };
    }
    createAnchor(pose) {
      if (!this._active) return Promise.reject(new DOMException('Frame is not active', 'InvalidStateError'));
      return this.session._createAnchor(pose);
    }
  }

  class MockSession extends EventTarget {
    constructor(mode, init) {
      super();
      this.mode = mode;
      const features = [...(init.requiredFeatures || []), ...(init.optionalFeatures || [])];
      this.enabledFeatures = ['viewer', 'local', ...features.filter((f) => ['hit-test', 'dom-overlay', 'anchors', 'light-estimation'].includes(f))];
      this.environmentBlendMode = 'alpha-blend';
      this.interactionMode = 'screen-space';
      this.visibilityState = 'visible';
      this.preferredReflectionFormat = 'srgba8';
      this.renderState = { baseLayer: null, depthNear: 0.1, depthFar: 1000, inlineVerticalFieldOfView: null };
      this.domOverlayState = init.domOverlay && features.includes('dom-overlay') ? { type: 'screen' } : null;
      this.inputSources = [];
      this._callbacks = new Map();
      this._id = 0;
      this._ended = false;
      this._anchors = new Set();
      this._start = performance.now();
      if (!ctl.lightEstimate) this.requestLightProbe = undefined;
      const tick = (now) => {
        if (this._ended) return;
        drawFeed();
        const callbacks = [...this._callbacks.values()];
        this._callbacks.clear();
        const frame = new MockFrame(this, now);
        for (const cb of callbacks) {
          try {
            cb(now, frame);
          } catch (err) {
            console.error('XR frame callback failed', err);
          }
        }
        frame._active = false;
        ctl.frames++;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
    updateRenderState(state) {
      Object.assign(this.renderState, state);
    }
    requestReferenceSpace(type) {
      if (!['viewer', 'local'].includes(type)) return Promise.reject(new DOMException(`${type} not supported`, 'NotSupportedError'));
      return Promise.resolve(new MockSpace(type));
    }
    requestHitTestSource() {
      if (ctl.failHitTest) return Promise.reject(new DOMException('Hit testing is unavailable', 'NotSupportedError'));
      return Promise.resolve({
        _cancelled: false,
        cancel() {
          this._cancelled = true;
        },
      });
    }
    requestLightProbe() {
      return Promise.resolve(Object.assign(new EventTarget(), { probeSpace: new MockSpace('probe') }));
    }
    requestAnimationFrame(cb) {
      const id = ++this._id;
      this._callbacks.set(id, cb);
      return id;
    }
    cancelAnimationFrame(id) {
      this._callbacks.delete(id);
    }
    updateTargetFrameRate() {
      return Promise.resolve();
    }
    _createAnchor(transform) {
      const anchor = {
        anchorSpace: new MockSpace('anchor', transform),
        delete: () => this._anchors.delete(anchor),
      };
      this._anchors.add(anchor);
      return Promise.resolve(anchor);
    }
    end() {
      if (this._ended) return Promise.reject(new DOMException('Session already ended', 'InvalidStateError'));
      this._ended = true;
      ctl.session = null;
      hideFeed(this._gl?.canvas);
      const event = new Event('end');
      event.session = this;
      this.dispatchEvent(event);
      return Promise.resolve();
    }
  }

  const xr = Object.assign(new EventTarget(), {
    isSessionSupported: (mode) => Promise.resolve(mode === 'immersive-ar'),
    requestSession(mode, init = {}) {
      const activation = navigator.userActivation ? navigator.userActivation.isActive : true;
      ctl.requests.push({ mode, required: init.requiredFeatures || [], optional: init.optionalFeatures || [], userActivation: activation });
      if (mode !== 'immersive-ar') return Promise.reject(new DOMException('Unsupported mode', 'NotSupportedError'));
      if (!activation) return Promise.reject(new DOMException('requestSession needs a user gesture', 'SecurityError'));
      if (ctl.session) return Promise.reject(new DOMException('A session is already active', 'InvalidStateError'));
      if (ctl.denyCamera) return Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
      const session = new MockSession(mode, init);
      ctl.session = session;
      return Promise.resolve(session);
    },
  });

  Object.defineProperty(Navigator.prototype, 'xr', { configurable: true, get: () => xr });
  window.XRRigidTransform = MockRigidTransform;
  window.XRWebGLLayer = MockWebGLLayer;
  delete window.XRWebGLBinding; // use the XRWebGLLayer path in three.js
  // The browser's own makeXRCompatible() rejects on machines without XR hardware.
  for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (C) Object.defineProperty(C.prototype, 'makeXRCompatible', { configurable: true, writable: true, value: () => Promise.resolve() });
  }
})();
