import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import type { BuiltModel } from './modelFactory';
import { createContactShadow } from './contactShadow';
import { createDimensionGuides, type DimensionGuides } from './dimensions';
import { createScaleFigure, FIGURE_HEIGHT } from './scaleFigure';
import { prepareForRendering } from './loader';
import { formatDistance, formatLength, type UnitSystem } from '../utils/units';

export interface ViewerOptions {
  /** Orbit/zoom with mouse & touch. */
  controls?: boolean;
  /** Needed to read pixels back (thumbnails). */
  preserveDrawingBuffer?: boolean;
  /** Initial camera direction in degrees. */
  view?: { azimuth: number; elevation: number };
  /** Extra empty space around the object, 0.1 = 10%. */
  padding?: number;
  maxPixelRatio?: number;
}

const DEG = Math.PI / 180;

/**
 * Product viewer: studio lighting (image-based + soft key light), Khronos PBR Neutral tone mapping for
 * accurate product colours, shape-accurate contact shadow, optional dimension guides and a 1.75 m
 * person for scale. Renders on demand to save battery.
 */
export class ProductViewer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 1, 0.01, 200);
  readonly controls: OrbitControls | null = null;

  private readonly container: HTMLElement;
  private readonly labelRenderer: CSS2DRenderer;
  private readonly resizeObserver: ResizeObserver;
  private readonly stage = new THREE.Group();
  private readonly keyLight = new THREE.DirectionalLight('#ffffff', 1.25);
  private readonly shadowCatcher: THREE.Mesh;
  private readonly opts: Required<Pick<ViewerOptions, 'padding'>> & ViewerOptions;

  private model: BuiltModel | null = null;
  private contactShadow: THREE.Mesh | null = null;
  private guides: DimensionGuides | null = null;
  private guideLabels: { el: HTMLElement; meters: number }[] = [];
  private figure: THREE.Group | null = null;
  private figureLabel: HTMLElement | null = null;
  private units: UnitSystem = 'metric';
  private dimensionsVisible = false;
  private figureVisible = false;
  private needsRender = true;
  private raf = 0;
  private disposed = false;
  private renderListeners = new Set<() => void>();

  constructor(container: HTMLElement, options: ViewerOptions = {}) {
    this.container = container;
    this.opts = { padding: 0.12, controls: true, ...options };

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: options.preserveDrawingBuffer ?? false,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, options.maxPixelRatio ?? 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.setAttribute('aria-label', '3D product view');
    renderer.domElement.setAttribute('role', 'img');
    container.appendChild(renderer.domElement);
    this.renderer = renderer;

    this.labelRenderer = new CSS2DRenderer();
    Object.assign(this.labelRenderer.domElement.style, {
      position: 'absolute',
      inset: '0',
      pointerEvents: 'none',
    });
    container.appendChild(this.labelRenderer.domElement);

    // Image-based lighting: a neutral, softly lit room. Gives realistic reflections on leather,
    // lacquer and metal without any external HDR download.
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(room, 0.04).texture;
    this.scene.environmentIntensity = 0.75;
    room.dispose();
    pmrem.dispose();

    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.radius = 6;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.015;
    this.scene.add(this.keyLight, this.keyLight.target);

    this.shadowCatcher = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShadowMaterial({ opacity: 0.13, depthWrite: false }),
    );
    this.shadowCatcher.receiveShadow = true;
    this.shadowCatcher.userData.ignoreBounds = true;
    this.scene.add(this.shadowCatcher);
    this.scene.add(this.stage);

    if (this.opts.controls) {
      const controls = new OrbitControls(this.camera, renderer.domElement);
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controls.rotateSpeed = 0.7;
      controls.zoomSpeed = 0.9;
      controls.enablePan = false;
      controls.autoRotateSpeed = 0.8;
      controls.addEventListener('change', () => this.invalidate());
      controls.addEventListener('start', () => {
        controls.autoRotate = false;
      });
      (this as { controls: OrbitControls | null }).controls = controls;
    }

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    this.loop();
  }

  /** Subscribe to every rendered frame (used for thumbnail capture). */
  onRender(listener: () => void): () => void {
    this.renderListeners.add(listener);
    return () => this.renderListeners.delete(listener);
  }

  setModel(model: BuiltModel | null, { keepView = false }: { keepView?: boolean } = {}): void {
    const previousDirection = keepView && this.model ? this.viewDirection() : null;
    this.clearStage();
    this.model = model;
    if (!model) {
      this.invalidate();
      return;
    }
    prepareForRendering(model.object, this.renderer.capabilities.getMaxAnisotropy());
    this.stage.add(model.object);

    if (model.placement === 'floor') {
      this.contactShadow = createContactShadow(this.renderer, model.object);
      this.stage.add(this.contactShadow);
    }

    this.guides = createDimensionGuides(model.dimensions, model.placement, {
      color: '#2b2a27',
      thickness: Math.max(0.003, Math.max(model.dimensions.width, model.dimensions.height) * 0.0022),
    });
    for (const anchor of this.guides.labels) {
      const el = document.createElement('div');
      el.className = `dim-label dim-label--${anchor.key}`;
      const obj = new CSS2DObject(el);
      obj.position.copy(anchor.position);
      this.guides.group.add(obj);
      this.guideLabels.push({ el, meters: anchor.meters });
    }
    this.guides.group.visible = this.dimensionsVisible;
    this.stage.add(this.guides.group);
    this.updateLabels();

    this.layoutFigure();
    this.layoutLights();
    this.frame(previousDirection);
    this.invalidate();
  }

  setUnits(units: UnitSystem): void {
    this.units = units;
    this.updateLabels();
    this.invalidate();
  }

  setDimensionsVisible(visible: boolean): void {
    this.dimensionsVisible = visible;
    if (this.guides) this.guides.group.visible = visible;
    this.frame(this.viewDirection(), true);
    this.invalidate();
  }

  setFigureVisible(visible: boolean): void {
    this.figureVisible = visible;
    this.layoutFigure();
    this.frame(this.viewDirection(), true);
    this.invalidate();
  }

  setAutoRotate(enabled: boolean): void {
    if (this.controls) this.controls.autoRotate = enabled;
  }

  resetView(): void {
    this.frame(null);
    this.invalidate();
  }

  invalidate(): void {
    this.needsRender = true;
  }

  /** Renders synchronously and returns the canvas (for thumbnails). */
  renderNow(): HTMLCanvasElement {
    this.render();
    return this.renderer.domElement;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObserver.disconnect();
    this.clearStage();
    this.controls?.dispose();
    this.scene.environment?.dispose();
    (this.shadowCatcher.material as THREE.Material).dispose();
    this.shadowCatcher.geometry.dispose();
    this.figure?.userData.dispose?.();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
    this.labelRenderer.domElement.remove();
  }

  // ── internals ────────────────────────────────────────────────────────────

  private clearStage(): void {
    if (this.model) this.stage.remove(this.model.object);
    if (this.contactShadow) {
      this.stage.remove(this.contactShadow);
      this.contactShadow.userData.dispose?.();
      this.contactShadow = null;
    }
    if (this.guides) {
      this.guides.group.traverse((o) => {
        if (o instanceof CSS2DObject) o.element.remove();
      });
      this.stage.remove(this.guides.group);
      this.guides.dispose();
      this.guides = null;
    }
    this.guideLabels = [];
  }

  private updateLabels(): void {
    for (const { el, meters } of this.guideLabels) el.textContent = formatLength(meters, this.units);
    if (this.figureLabel) this.figureLabel.textContent = `${formatDistance(FIGURE_HEIGHT, this.units)} person`;
  }

  private layoutFigure(): void {
    if (!this.figure && this.figureVisible) {
      this.figure = createScaleFigure();
      this.figure.userData.ignoreBounds = true;
      const el = document.createElement('div');
      el.className = 'figure-label';
      const label = new CSS2DObject(el);
      label.position.set(0, -0.06, 0.05);
      this.figure.add(label);
      this.figureLabel = el;
      this.scene.add(this.figure);
      this.updateLabels();
    }
    if (!this.figure) return;
    this.figure.visible = this.figureVisible && !!this.model;
    if (this.figureLabel) this.figureLabel.style.display = this.figure.visible ? '' : 'none';
    if (!this.model) return;
    const d = this.model.dimensions;
    if (this.model.placement === 'wall') {
      // Stand in front of the wall, offset to the left, wall item hung at eye-ish level.
      this.figure.position.set(-(d.width / 2 + 0.4), -1.5, 0.35);
    } else {
      this.figure.position.set(-(d.width / 2 + 0.35), 0, 0);
    }
  }

  private layoutLights(): void {
    if (!this.model) return;
    const d = this.model.dimensions;
    const span = Math.max(d.width, d.depth, d.height, 0.3);
    const center = this.model.placement === 'wall' ? new THREE.Vector3(0, 0, d.depth / 2) : new THREE.Vector3(0, d.height / 2, 0);
    this.keyLight.position.set(center.x - span * 0.9, center.y + span * 2.2 + 1, center.z + span * 1.4 + 0.8);
    this.keyLight.target.position.copy(center);
    const cam = this.keyLight.shadow.camera;
    const half = span * 0.9 + (this.figureVisible ? 1.2 : 0.4);
    cam.left = -half;
    cam.right = half;
    cam.top = half;
    cam.bottom = -half;
    cam.near = 0.1;
    cam.far = span * 6 + 10;
    cam.updateProjectionMatrix();

    const size = span * 6 + 4;
    this.shadowCatcher.scale.set(size, size, 1);
    if (this.model.placement === 'wall') {
      this.shadowCatcher.rotation.set(0, 0, 0);
      this.shadowCatcher.position.set(0, 0, -0.001);
    } else {
      this.shadowCatcher.rotation.set(-Math.PI / 2, 0, 0);
      this.shadowCatcher.position.set(0, 0, 0);
    }
  }

  private viewDirection(): THREE.Vector3 {
    const target = this.controls?.target ?? new THREE.Vector3();
    return this.camera.position.clone().sub(target).normalize();
  }

  /** Frames everything worth seeing as tightly as the padding allows. */
  private frame(direction: THREE.Vector3 | null, keepDirection = false): void {
    if (!this.model) return;
    const d = this.model.dimensions;
    const wall = this.model.placement === 'wall';
    const box = new THREE.Box3(
      new THREE.Vector3(-d.width / 2, wall ? -d.height / 2 : 0, wall ? 0 : -d.depth / 2),
      new THREE.Vector3(d.width / 2, wall ? d.height / 2 : d.height, wall ? d.depth : d.depth / 2),
    );
    if (this.dimensionsVisible) box.expandByVector(new THREE.Vector3(0.14, 0.06, 0.14));
    if (this.figureVisible && this.figure) {
      const f = this.figure.position;
      box.expandByPoint(new THREE.Vector3(f.x - 0.26, f.y, f.z));
      box.expandByPoint(new THREE.Vector3(f.x, f.y + FIGURE_HEIGHT, f.z));
    }
    const target = box.getCenter(new THREE.Vector3());

    let dir: THREE.Vector3;
    if (direction && (keepDirection || direction.lengthSq() > 0)) {
      dir = direction.clone().normalize();
    } else {
      const view = this.opts.view ?? (wall ? { azimuth: 18, elevation: 6 } : { azimuth: 32, elevation: 17 });
      const az = view.azimuth * DEG;
      const el = view.elevation * DEG;
      dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    }

    const aspect = Math.max(this.camera.aspect, 0.2);
    const tanV = Math.tan((this.camera.fov * DEG) / 2) / (1 + this.opts.padding);
    const tanH = tanV * aspect;
    const forward = dir.clone().negate();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
    const up = new THREE.Vector3().crossVectors(right, forward).normalize();
    let distance = 0;
    const corner = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
      const q = corner.clone().sub(target);
      const along = q.dot(dir);
      distance = Math.max(distance, along + Math.abs(q.dot(right)) / tanH, along + Math.abs(q.dot(up)) / tanV);
    }
    distance = Math.max(distance, 0.3);

    this.camera.position.copy(target).addScaledVector(dir, distance);
    this.camera.near = Math.max(0.01, distance / 100);
    this.camera.far = distance * 20 + 10;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(target);

    if (this.controls) {
      const controls = this.controls;
      controls.target.copy(target);
      controls.minDistance = Math.max(0.15, distance * 0.35);
      controls.maxDistance = distance * 3;
      controls.maxPolarAngle = wall ? Math.PI * 0.62 : Math.PI / 2 - 0.03;
      controls.minPolarAngle = wall ? Math.PI * 0.3 : 0.05;
      controls.minAzimuthAngle = wall ? -75 * DEG : -Infinity;
      controls.maxAzimuthAngle = wall ? 75 * DEG : Infinity;
      controls.update();
    }
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (w === 0 || h === 0) return;
    this.renderer.setSize(w, h, false);
    this.labelRenderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.model) this.frame(this.viewDirection(), true);
    this.invalidate();
  }

  private render(): void {
    this.renderer.render(this.scene, this.camera);
    this.labelRenderer.render(this.scene, this.camera);
    this.renderListeners.forEach((l) => l());
  }

  private loop = (): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const moved = this.controls ? this.controls.update() : false;
    if (moved || this.needsRender) {
      this.needsRender = false;
      this.render();
    }
  };
}
