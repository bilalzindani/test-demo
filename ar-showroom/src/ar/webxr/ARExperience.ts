import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { XREstimatedLight } from 'three/addons/webxr/XREstimatedLight.js';
import type { Product, Selection } from '../../data/types';
import { buildProductModel, type BuiltModel } from '../../three/modelFactory';
import { prepareForRendering } from '../../three/loader';
import { createContactShadow } from '../../three/contactShadow';
import { createDimensionGuides, type DimensionGuides } from '../../three/dimensions';
import { formatDistance, formatLength } from '../../utils/units';
import { unitsStore } from '../../state/store';
import {
  INITIAL_AR_STATE,
  arStore,
  getARController,
  getAROverlay,
  patchAR,
  setARController,
  showARHint,
  type ARController,
  type ARItemInfo,
  type AROverlayElements,
} from '../arStore';

/**
 * In-browser AR with WebXR (Chrome on ARCore Android, Samsung Internet, Meta Quest).
 *
 *  - hit-test against real floors/walls, a reticle shows where the item will go
 *  - the item previews live under the reticle, tap to place; it is then anchored (WebXR anchors)
 *    so it stays put while you walk around it
 *  - drag to move, twist with two fingers to rotate; SCALE IS LOCKED at 100%: true size, always
 *  - lighting estimated from the camera feed (XREstimatedLight), soft shadows on the real floor
 *  - several items at once, dimension labels and a tape measure
 */

interface Item {
  info: ARItemInfo;
  product: Product;
  selection: Selection;
  model: BuiltModel;
  /** Anchor space; matrix follows the WebXR anchor (or stays fixed without anchors). */
  pivot: THREE.Group;
  /** The item's position/rotation relative to its anchor. */
  holder: THREE.Group;
  guides: DimensionGuides;
  labels: { el: HTMLElement; position: THREE.Vector3; meters: number }[];
  anchor: XRAnchor | null;
  placed: boolean;
  disposeExtras: () => void;
}

type FrameTask = (frame: XRFrame) => void;

const UP = new THREE.Vector3(0, 1, 0);
const TAP_MS = 300;
const TAP_PX = 10;

let uidCounter = 0;

export class ARExperience implements ARController {
  static current: ARExperience | null = null;

  /**
   * Starts AR. MUST be called synchronously from a user gesture (click/tap): the WebXR session
   * request is the first thing that happens.
   */
  static start(first: { product: Product; selection: Selection }): Promise<ARExperience> {
    const overlay = getAROverlay();
    if (!overlay) return Promise.reject(new Error('AR overlay is not mounted'));
    const xr = (navigator as Navigator & { xr?: XRSystem }).xr;
    if (!xr) return Promise.reject(new Error('WebXR is not available'));
    overlay.root.dataset.active = 'true';
    arStore.set({ ...INITIAL_AR_STATE, active: true, phase: 'starting', loading: true, want: first.product.placement });
    const sessionPromise = xr.requestSession('immersive-ar', {
      requiredFeatures: ['hit-test'],
      optionalFeatures: ['dom-overlay', 'light-estimation', 'anchors'],
      domOverlay: { root: overlay.root },
    });
    return sessionPromise.then(
      async (session) => {
        let exp: ARExperience | null = null;
        try {
          exp = new ARExperience(session, overlay);
          ARExperience.current = exp;
          setARController(exp);
          await exp.init();
        } catch (err) {
          // The camera session is open but we can't draw into it: close it so the page comes back.
          if (exp) exp.onSessionEnd();
          else {
            overlay.root.dataset.active = 'false';
            arStore.set({ ...INITIAL_AR_STATE });
          }
          session.end().catch(() => undefined);
          throw err;
        }
        void exp.addProduct(first.product, first.selection);
        return exp;
      },
      (err: Error) => {
        overlay.root.dataset.active = 'false';
        arStore.set({ ...INITIAL_AR_STATE });
        throw err;
      },
    );
  }

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera();
  private readonly reticle: THREE.Group;
  private readonly floorCatcher: THREE.Mesh;
  private readonly shadowLight = new THREE.DirectionalLight('#ffffff', 1.6);
  private readonly hemiLight = new THREE.HemisphereLight('#ffffff', '#8c8173', 1.1);
  private readonly xrLight: XREstimatedLight;
  private readonly raycaster = new THREE.Raycaster();
  private envTexture: THREE.Texture | null = null;

  private refSpace: XRReferenceSpace | null = null;
  private hitSource: XRHitTestSource | null = null;
  private items: Item[] = [];
  private pending: Item | null = null;
  private selected: Item | null = null;
  private frameTasks: FrameTask[] = [];
  private ended = false;
  private lastHit: { position: THREE.Vector3; normal: THREE.Vector3 } | null = null;

  // Measuring
  private measurePoints: THREE.Vector3[] = [];
  private readonly measureGroup = new THREE.Group();
  private measureLabel: HTMLElement | null = null;

  // Gestures
  private pointers = new Map<number, { x: number; y: number; sx: number; sy: number; t: number }>();
  private drag: { item: Item; plane: THREE.Plane; offset: THREE.Vector3; moved: boolean } | null = null;
  private twist: { item: Item; angle0: number; yaw0: number; dist0: number; warned: boolean } | null = null;
  private readonly cleanupFns: (() => void)[] = [];

  private constructor(
    private readonly session: XRSession,
    private readonly overlay: AROverlayElements,
  ) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(window.devicePixelRatio || 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType('local');
    this.renderer = renderer;

    // Created before setSession(): it requests the light probe on 'sessionstart'.
    this.xrLight = new XREstimatedLight(renderer, true);
    this.xrLight.addEventListener('estimationstart', this.onEstimationStart);
    this.xrLight.addEventListener('estimationend', this.onEstimationEnd);
    this.scene.add(this.xrLight);
    this.xrLight.directionalLight.visible = false; // its values drive our shadow-casting light

    const pmrem = new THREE.PMREMGenerator(renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.55;

    this.scene.add(this.hemiLight);
    const sl = this.shadowLight;
    sl.castShadow = true;
    sl.shadow.mapSize.set(1024, 1024);
    sl.shadow.radius = 5;
    sl.shadow.bias = -0.0005;
    sl.shadow.normalBias = 0.02;
    const cam = sl.shadow.camera;
    cam.left = cam.bottom = -2.5;
    cam.right = cam.top = 2.5;
    cam.near = 0.1;
    cam.far = 12;
    this.scene.add(sl, sl.target);

    this.floorCatcher = new THREE.Mesh(
      new THREE.PlaneGeometry(30, 30).rotateX(-Math.PI / 2),
      new THREE.ShadowMaterial({ opacity: 0.28, depthWrite: false }),
    );
    this.floorCatcher.receiveShadow = true;
    this.floorCatcher.visible = false;
    this.floorCatcher.renderOrder = -1;
    this.scene.add(this.floorCatcher);

    this.reticle = createReticle();
    this.reticle.visible = false;
    this.scene.add(this.reticle);
    this.scene.add(this.measureGroup);
  }

  private async init(): Promise<void> {
    const { session, renderer } = this;
    session.addEventListener('end', this.onSessionEnd);
    await renderer.xr.setSession(session);
    this.refSpace = renderer.xr.getReferenceSpace();
    const viewerSpace = await session.requestReferenceSpace('viewer');
    this.hitSource = (await session.requestHitTestSource?.({ space: viewerSpace })) ?? null;

    if (!session.domOverlayState) {
      // No DOM overlay (e.g. some headsets): screen taps arrive as XR "select" events.
      session.addEventListener('select', this.onXRSelect);
    } else {
      // UI taps must not also count as XR "select" input.
      const block = (e: Event) => e.preventDefault();
      this.overlay.root.addEventListener('beforexrselect', block);
      this.cleanupFns.push(() => this.overlay.root.removeEventListener('beforexrselect', block));
    }

    const g = this.overlay.gestures;
    g.addEventListener('pointerdown', this.onPointerDown);
    g.addEventListener('pointermove', this.onPointerMove);
    g.addEventListener('pointerup', this.onPointerUp);
    g.addEventListener('pointercancel', this.onPointerUp);
    this.cleanupFns.push(() => {
      g.removeEventListener('pointerdown', this.onPointerDown);
      g.removeEventListener('pointermove', this.onPointerMove);
      g.removeEventListener('pointerup', this.onPointerUp);
      g.removeEventListener('pointercancel', this.onPointerUp);
    });

    patchAR({ phase: 'scanning' });
    renderer.setAnimationLoop(this.onFrame);
  }

  // ── Public API (used by the overlay UI) ─────────────────────────────────

  async addProduct(product: Product, selection: Selection): Promise<void> {
    if (this.ended) return;
    if (this.pending) this.removeItem(this.pending);
    patchAR({ loading: true, sheetOpen: false, want: product.placement, measuring: false });
    this.setMeasuring(false);
    try {
      const model = await buildProductModel(product, selection);
      if (this.ended) {
        model.dispose();
        return;
      }
      const item = this.createItem(product, selection, model);
      this.pending = item;
      item.pivot.visible = false; // shown once a surface is found
      patchAR({
        loading: false,
        pending: item.info,
        phase: this.lastHit ? 'placing' : 'scanning',
      });
      this.select(null);
    } catch (err) {
      console.error(err);
      patchAR({ loading: false, error: `Couldn’t load ${product.name}. Check your connection and try again.` });
    }
  }

  /** Places the pending item where the reticle is. */
  place(): void {
    const item = this.pending;
    if (!item || !this.lastHit) {
      showARHint(item?.info.placement === 'wall' ? 'Point at a wall first' : 'Point at the floor first');
      return;
    }
    item.placed = true;
    item.pivot.visible = true;
    this.pending = null;
    this.items.push(item);
    this.anchorItem(item);
    this.select(item);
    patchAR({ phase: 'placed', pending: null, items: this.items.map((i) => i.info) });
    if ('vibrate' in navigator) navigator.vibrate?.(12);
  }

  /** Drops the item that is waiting to be placed. */
  cancelPending(): void {
    if (!this.pending) return;
    this.removeItem(this.pending);
    patchAR({ phase: this.items.length ? 'placed' : 'scanning' });
  }

  /** Picks the selected item up again: it follows the reticle until placed. */
  pickUpSelected(): void {
    const item = this.selected;
    if (!item) return;
    this.items = this.items.filter((i) => i !== item);
    item.placed = false;
    item.anchor?.delete();
    item.anchor = null;
    // Keep it exactly where it is until the reticle takes over (no jump to the room origin).
    const world = item.holder.getWorldPosition(new THREE.Vector3());
    item.pivot.matrix.identity();
    item.holder.position.copy(world);
    if (this.pending) this.removeItem(this.pending);
    this.pending = item;
    this.select(null);
    patchAR({ pending: item.info, phase: 'placing', items: this.items.map((i) => i.info), want: item.info.placement });
  }

  rotateSelected(degrees: number): void {
    const item = this.selected;
    if (!item || item.info.placement === 'wall') return;
    item.holder.rotation.y += THREE.MathUtils.degToRad(degrees);
  }

  duplicateSelected(): void {
    if (this.selected) void this.addProduct(this.selected.product, this.selected.selection);
  }

  deleteSelected(): void {
    const item = this.selected;
    if (!item) return;
    this.removeItem(item);
    this.items = this.items.filter((i) => i !== item);
    this.select(this.items[this.items.length - 1] ?? null);
    patchAR({ items: this.items.map((i) => i.info), phase: this.items.length ? 'placed' : this.pending ? 'placing' : 'scanning' });
  }

  selectByUid(uid: number): void {
    this.select(this.items.find((i) => i.info.uid === uid) ?? null);
  }

  setDimensionsVisible(on: boolean): void {
    patchAR({ showDims: on });
    this.updateGuideVisibility();
  }

  setMeasuring(on: boolean): void {
    patchAR({ measuring: on });
    if (!on) this.clearMeasure();
    this.reticle.visible = false;
  }

  addMeasurePoint(): void {
    if (!this.lastHit) {
      showARHint('Point at a surface to measure from');
      return;
    }
    if (this.measurePoints.length >= 2) this.clearMeasure();
    this.measurePoints.push(this.lastHit.position.clone());
    this.rebuildMeasure(null);
    if ('vibrate' in navigator) navigator.vibrate?.(8);
  }

  clearMeasure(): void {
    this.measurePoints = [];
    this.rebuildMeasure(null);
  }

  end(): void {
    if (!this.ended) this.session.end().catch(() => this.onSessionEnd());
  }

  // ── Items ────────────────────────────────────────────────────────────────

  private createItem(product: Product, selection: Selection, model: BuiltModel): Item {
    const uid = ++uidCounter;
    prepareForRendering(model.object, this.renderer.capabilities.getMaxAnisotropy());
    model.object.traverse((o) => {
      o.userData.arUid = uid;
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = !o.userData.isRug;
        mesh.receiveShadow = Boolean(o.userData.isRug);
      }
    });
    const pivot = new THREE.Group();
    pivot.matrixAutoUpdate = false;
    const holder = new THREE.Group();
    holder.add(model.object);
    pivot.add(holder);
    this.scene.add(pivot);

    const extras: THREE.Object3D[] = [];
    if (product.placement === 'floor') {
      const shadow = createContactShadow(this.renderer, model.object, { opacity: 0.75 });
      holder.add(shadow);
      extras.push(shadow);
    }
    const guides = createDimensionGuides(model.dimensions, product.placement, {
      color: '#ffffff',
      thickness: 0.005,
      offset: 0.07,
      onTop: true,
    });
    guides.group.visible = false;
    holder.add(guides.group);
    const labels = guides.labels.map((l) => {
      const el = document.createElement('div');
      el.className = 'ar-label';
      el.style.display = 'none';
      this.overlay.labels.appendChild(el);
      return { el, position: l.position.clone(), meters: l.meters };
    });

    const info: ARItemInfo = {
      uid,
      productId: product.id,
      name: product.name,
      thumbnail: product.thumbnail,
      dimensions: model.dimensions,
      placement: product.placement,
      detail: '',
    };
    return {
      info,
      product,
      selection,
      model,
      pivot,
      holder,
      guides,
      labels,
      anchor: null,
      placed: false,
      disposeExtras: () => {
        for (const e of extras) {
          e.userData.dispose?.();
          const m = e as THREE.Mesh;
          m.geometry?.dispose();
          (m.material as THREE.Material | undefined)?.dispose?.();
        }
        guides.dispose();
        labels.forEach((l) => l.el.remove());
      },
    };
  }

  private removeItem(item: Item): void {
    item.anchor?.delete();
    item.anchor = null;
    this.scene.remove(item.pivot);
    item.disposeExtras();
    item.model.dispose();
    if (this.pending === item) {
      this.pending = null;
      patchAR({ pending: null });
    }
    if (this.selected === item) this.selected = null;
  }

  private select(item: Item | null): void {
    this.selected = item;
    this.updateGuideVisibility();
    patchAR({ selected: item?.info.uid ?? null });
  }

  private updateGuideVisibility(): void {
    const show = arStore.get().showDims;
    for (const i of [...this.items, ...(this.pending ? [this.pending] : [])]) {
      const visible = show && (i === this.selected || i === this.pending);
      i.guides.group.visible = visible;
      if (!visible) i.labels.forEach((l) => (l.el.style.display = 'none'));
    }
  }

  /** Re-anchors an item at its current world position (WebXR anchors keep it fixed to the room). */
  private anchorItem(item: Item): void {
    this.frameTasks.push((frame) => {
      if (!this.refSpace || typeof frame.createAnchor !== 'function') return;
      const world = new THREE.Vector3();
      item.holder.getWorldPosition(world);
      const pose = new XRRigidTransform({ x: world.x, y: world.y, z: world.z });
      frame
        .createAnchor(pose, this.refSpace)
        ?.then((anchor) => {
          if (!item.placed || this.ended) {
            anchor.delete();
            return;
          }
          item.anchor?.delete();
          item.anchor = anchor;
          item.pivot.matrix.makeTranslation(world.x, world.y, world.z);
          item.holder.position.set(0, 0, 0);
        })
        .catch(() => undefined); // anchors are optional: the item simply stays in local space
    });
  }

  // ── Frame loop ───────────────────────────────────────────────────────────

  private onFrame = (_time: number, frame?: XRFrame): void => {
    if (!frame || !this.refSpace) return;
    const tasks = this.frameTasks;
    this.frameTasks = [];
    tasks.forEach((t) => t(frame));

    const pose = frame.getViewerPose(this.refSpace);
    const tracking = !pose ? 'lost' : pose.emulatedPosition ? 'limited' : 'normal';
    if (arStore.get().tracking !== tracking) patchAR({ tracking });

    // Anchored items follow their anchors as tracking improves.
    for (const item of this.items) {
      if (item.anchor && frame.trackedAnchors?.has(item.anchor)) {
        const p = frame.getPose(item.anchor.anchorSpace, this.refSpace);
        if (p) item.pivot.matrix.fromArray(p.transform.matrix);
      }
    }

    this.updateHitTest(frame);
    this.updateLighting();
    this.renderer.render(this.scene, this.camera);
    this.updateLabels();
  };

  private updateHitTest(frame: XRFrame): void {
    const state = arStore.get();
    const want = this.pending?.info.placement ?? state.want;
    const anySurface = state.measuring;
    let found: { position: THREE.Vector3; normal: THREE.Vector3; matrix: THREE.Matrix4 } | null = null;
    if (this.hitSource && this.refSpace) {
      const m = new THREE.Matrix4();
      for (const result of frame.getHitTestResults(this.hitSource)) {
        const p = result.getPose(this.refSpace);
        if (!p) continue;
        m.fromArray(p.transform.matrix);
        const normal = UP.clone().transformDirection(m);
        const ok = anySurface || (want === 'wall' ? Math.abs(normal.y) < 0.35 : normal.y > 0.8);
        if (ok) {
          found = { position: new THREE.Vector3().setFromMatrixPosition(m), normal, matrix: m.clone() };
          break;
        }
      }
    }
    this.lastHit = found ? { position: found.position, normal: found.normal } : null;

    const showReticle = Boolean(found) && (Boolean(this.pending) || state.measuring);
    this.reticle.visible = showReticle;
    if (found && showReticle) {
      this.reticle.matrix.copy(found.matrix);
      this.reticle.matrixWorldNeedsUpdate = true;
    }

    if (this.pending) {
      const item = this.pending;
      if (found) {
        const target = found.position;
        const h = item.holder;
        if (!item.pivot.visible) {
          h.position.copy(target);
          item.pivot.visible = true;
        } else {
          h.position.lerp(target, 0.45); // smooth out hit-test jitter
        }
        if (item.info.placement === 'wall') {
          const n = new THREE.Vector3(found.normal.x, 0, found.normal.z).normalize();
          h.rotation.set(0, Math.atan2(n.x, n.z), 0);
        } else {
          const cam = new THREE.Vector3();
          this.xrCamera().getWorldPosition(cam);
          h.rotation.set(0, Math.atan2(cam.x - h.position.x, cam.z - h.position.z), 0);
        }
      }
      const phase = found ? 'placing' : 'scanning';
      if (state.phase !== phase && !this.items.length) patchAR({ phase });
      else if (this.items.length && state.phase !== 'placing') patchAR({ phase: 'placing' });
    }
    if (Boolean(found) !== state.surfaceFound) patchAR({ surfaceFound: Boolean(found) });

    if (state.measuring && this.measurePoints.length === 1) this.rebuildMeasure(found?.position ?? null);

    // Shared shadow-catching floor at the height of the first placed floor item.
    const firstOnFloor = this.items.find((i) => i.info.placement === 'floor');
    if (firstOnFloor) {
      const w = new THREE.Vector3();
      firstOnFloor.holder.getWorldPosition(w);
      this.floorCatcher.position.y = w.y + 0.001;
    }
    this.floorCatcher.visible = Boolean(firstOnFloor);
  }

  private updateLighting(): void {
    const focus = this.selected ?? this.pending ?? this.items[0];
    const target = new THREE.Vector3();
    if (focus) focus.holder.getWorldPosition(target);
    const dir = new THREE.Vector3(0.35, 1, 0.45);
    const est = this.xrLight.directionalLight;
    if (arStore.get().realLight && est.intensity > 0) {
      dir.copy(est.position).normalize();
      if (dir.y < 0.35) dir.setY(0.35).normalize(); // keep shadows on the floor, not stretched to infinity
      this.shadowLight.color.copy(est.color);
      this.shadowLight.intensity = est.intensity;
    }
    this.shadowLight.target.position.copy(target);
    this.shadowLight.position.copy(target).addScaledVector(dir, 5);
    this.floorCatcher.position.x = target.x;
    this.floorCatcher.position.z = target.z;
  }

  private onEstimationStart = (): void => {
    this.hemiLight.visible = false;
    if (this.xrLight.environment) this.scene.environment = this.xrLight.environment;
    this.scene.environmentIntensity = 1;
    patchAR({ realLight: true });
  };

  private onEstimationEnd = (): void => {
    this.hemiLight.visible = true;
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.55;
    this.shadowLight.intensity = 1.6;
    this.shadowLight.color.set('#ffffff');
    patchAR({ realLight: false });
  };

  // ── Labels & measuring ────────────────────────────────────────────────────

  private project(world: THREE.Vector3): { x: number; y: number; visible: boolean } {
    const cam = this.xrCamera();
    const v = world.clone().project(cam);
    const w = this.overlay.root.clientWidth || window.innerWidth;
    const h = this.overlay.root.clientHeight || window.innerHeight;
    const visible = v.z < 1 && v.z > -1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2;
    return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h, visible };
  }

  /** Positions a label at a projected point, kept fully on screen. */
  private placeLabel(el: HTMLElement, p: { x: number; y: number; visible: boolean }): void {
    el.style.display = p.visible ? '' : 'none';
    if (!p.visible) return;
    const w = this.overlay.root.clientWidth || window.innerWidth;
    const h = this.overlay.root.clientHeight || window.innerHeight;
    const halfW = el.offsetWidth / 2 + 6;
    const halfH = el.offsetHeight / 2 + 6;
    const x = Math.min(Math.max(p.x, halfW), w - halfW);
    const y = Math.min(Math.max(p.y, halfH), h - halfH);
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
  }

  private updateLabels(): void {
    const units = unitsStore.get();
    for (const item of [...this.items, ...(this.pending ? [this.pending] : [])]) {
      if (!item.guides.group.visible || !item.pivot.visible) continue;
      item.holder.updateWorldMatrix(true, false);
      for (const l of item.labels) {
        const world = l.position.clone().applyMatrix4(item.holder.matrixWorld);
        const text = formatLength(l.meters, units);
        if (l.el.textContent !== text) l.el.textContent = text;
        this.placeLabel(l.el, this.project(world));
      }
    }
    if (this.measureLabel) {
      const pts = this.measureGroup.userData.ends as THREE.Vector3[] | undefined;
      if (pts && pts.length === 2) {
        const mid = pts[0].clone().add(pts[1]).multiplyScalar(0.5);
        const text = formatDistance(pts[0].distanceTo(pts[1]), units);
        if (this.measureLabel.textContent !== text) this.measureLabel.textContent = text;
        this.placeLabel(this.measureLabel, this.project(mid));
      } else {
        this.measureLabel.style.display = 'none';
      }
    }
  }

  private rebuildMeasure(live: THREE.Vector3 | null): void {
    const g = this.measureGroup;
    for (const c of [...g.children]) {
      g.remove(c);
      const m = c as THREE.Mesh;
      m.geometry?.dispose();
      (m.material as THREE.Material).dispose();
    }
    const ends = this.measurePoints.length === 2 ? this.measurePoints : this.measurePoints.length === 1 && live ? [this.measurePoints[0], live] : [];
    g.userData.ends = ends;
    const material = () => new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true, opacity: 0.95 });
    for (const p of this.measurePoints) {
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 16, 12), material());
      dot.position.copy(p);
      dot.renderOrder = 10;
      g.add(dot);
    }
    if (ends.length === 2) {
      const len = ends[0].distanceTo(ends[1]);
      const line = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, len, 8), material());
      line.position.copy(ends[0]).add(ends[1]).multiplyScalar(0.5);
      line.quaternion.setFromUnitVectors(UP, ends[1].clone().sub(ends[0]).normalize());
      line.renderOrder = 10;
      g.add(line);
    }
    if (!this.measureLabel) {
      this.measureLabel = document.createElement('div');
      this.measureLabel.className = 'ar-label ar-label--measure';
      this.measureLabel.style.display = 'none';
      this.overlay.labels.appendChild(this.measureLabel);
    }
    const distance = ends.length === 2 ? ends[0].distanceTo(ends[1]) : null;
    const prev = arStore.get().measure;
    if (prev.points !== this.measurePoints.length || prev.distance !== distance) {
      patchAR({ measure: { points: this.measurePoints.length, distance } });
    }
  }

  // ── Gestures ─────────────────────────────────────────────────────────────

  private xrCamera(): THREE.PerspectiveCamera {
    const cam = this.renderer.xr.getCamera();
    return (cam.cameras[0] as THREE.PerspectiveCamera | undefined) ?? cam;
  }

  private rayFrom(x: number, y: number): THREE.Ray {
    const w = this.overlay.root.clientWidth || window.innerWidth;
    const h = this.overlay.root.clientHeight || window.innerHeight;
    this.raycaster.setFromCamera(new THREE.Vector2((x / w) * 2 - 1, -(y / h) * 2 + 1), this.xrCamera());
    return this.raycaster.ray;
  }

  private itemAt(x: number, y: number): Item | null {
    this.rayFrom(x, y);
    const hits = this.raycaster.intersectObjects(
      this.items.map((i) => i.model.object),
      true,
    );
    for (const h of hits) {
      const uid = h.object.userData.arUid as number | undefined;
      const item = this.items.find((i) => i.info.uid === uid);
      if (item) return item;
    }
    return null;
  }

  private startDrag(item: Item, x: number, y: number): void {
    const origin = new THREE.Vector3();
    item.holder.getWorldPosition(origin);
    const normal = item.info.placement === 'wall' ? new THREE.Vector3(0, 0, 1).applyQuaternion(item.holder.getWorldQuaternion(new THREE.Quaternion())) : UP.clone();
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, origin);
    const hit = this.rayFrom(x, y).intersectPlane(plane, new THREE.Vector3());
    if (!hit) return;
    this.drag = { item, plane, offset: origin.sub(hit), moved: false };
  }

  private onPointerDown = (e: PointerEvent): void => {
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() });
    const state = arStore.get();
    if (this.pointers.size === 1 && !state.measuring && state.phase === 'placed') {
      const target = this.itemAt(e.clientX, e.clientY) ?? this.selected;
      if (target) {
        if (target !== this.selected) this.select(target);
        this.startDrag(target, e.clientX, e.clientY);
      }
    } else if (this.pointers.size === 2 && this.selected) {
      this.drag = null;
      const [a, b] = [...this.pointers.values()];
      this.twist = {
        item: this.selected,
        angle0: Math.atan2(b.y - a.y, b.x - a.x),
        yaw0: this.selected.holder.rotation.y,
        dist0: Math.hypot(b.x - a.x, b.y - a.y),
        warned: false,
      };
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    p.x = e.clientX;
    p.y = e.clientY;
    if (this.twist && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      if (this.twist.item.info.placement === 'floor') this.twist.item.holder.rotation.y = this.twist.yaw0 - (angle - this.twist.angle0);
      const scale = Math.hypot(b.x - a.x, b.y - a.y) / Math.max(1, this.twist.dist0);
      if (!this.twist.warned && (scale > 1.25 || scale < 0.8)) {
        this.twist.warned = true;
        showARHint('Size is locked at 100%: this is its real size');
      }
      return;
    }
    if (this.drag && this.pointers.size === 1) {
      if (!this.drag.moved && Math.hypot(p.x - p.sx, p.y - p.sy) < TAP_PX) return;
      this.drag.moved = true;
      const hit = this.rayFrom(p.x, p.y).intersectPlane(this.drag.plane, new THREE.Vector3());
      if (!hit) return;
      const world = hit.add(this.drag.offset);
      const item = this.drag.item;
      item.pivot.updateWorldMatrix(true, false);
      item.holder.position.copy(item.pivot.worldToLocal(world));
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    const p = this.pointers.get(e.pointerId);
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.twist = null;
    if (!p) return;
    const isTap = performance.now() - p.t < TAP_MS && Math.hypot(p.x - p.sx, p.y - p.sy) < TAP_PX;
    const dragged = this.drag?.moved ? this.drag.item : null;
    if (this.pointers.size === 0) this.drag = null;
    if (dragged) this.anchorItem(dragged);
    if (isTap && e.type === 'pointerup') this.onTap(p.x, p.y);
  };

  private onTap(x: number, y: number): void {
    const state = arStore.get();
    if (state.sheetOpen) return;
    if (this.pending) {
      this.place();
      return;
    }
    if (state.measuring) {
      this.addMeasurePoint();
      return;
    }
    const item = this.itemAt(x, y);
    if (item) this.select(item);
  }

  private onXRSelect = (): void => {
    if (this.pending) this.place();
    else if (arStore.get().measuring) this.addMeasurePoint();
  };

  // ── Teardown ─────────────────────────────────────────────────────────────

  private onSessionEnd = (): void => {
    if (this.ended) return;
    this.ended = true;
    this.renderer.setAnimationLoop(null);
    this.cleanupFns.forEach((f) => f());
    this.session.removeEventListener('end', this.onSessionEnd);
    this.session.removeEventListener('select', this.onXRSelect);
    this.hitSource?.cancel();
    for (const item of [...this.items, ...(this.pending ? [this.pending] : [])]) this.removeItem(item);
    this.items = [];
    this.clearMeasure();
    this.measureLabel?.remove();
    this.overlay.labels.replaceChildren();
    this.xrLight.removeEventListener('estimationstart', this.onEstimationStart);
    this.xrLight.removeEventListener('estimationend', this.onEstimationEnd);
    this.envTexture?.dispose();
    this.floorCatcher.geometry.dispose();
    (this.floorCatcher.material as THREE.Material).dispose();
    this.reticle.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    });
    // three.js handles the same 'end' event after us (restores size, stops its loop): let it finish
    // before the renderer goes away.
    const renderer = this.renderer;
    setTimeout(() => {
      this.xrLight.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    }, 0);
    this.overlay.root.dataset.active = 'false';
    if (ARExperience.current === this) ARExperience.current = null;
    if (getARController() === this) setARController(null);
    arStore.set({ ...INITIAL_AR_STATE });
  };
}

/** Ring + centre dot lying flat on the detected surface. */
function createReticle(): THREE.Group {
  const g = new THREE.Group();
  g.matrixAutoUpdate = false;
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.085, 0.1, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95, depthWrite: false }),
  );
  const dot = new THREE.Mesh(
    new THREE.CircleGeometry(0.012, 24).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95, depthWrite: false }),
  );
  ring.renderOrder = 5;
  dot.renderOrder = 5;
  g.add(ring, dot);
  return g;
}
