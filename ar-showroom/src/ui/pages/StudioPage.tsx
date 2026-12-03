import { useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from 'react';
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { CATEGORIES } from '../../data/catalog';
import type { CategoryId, Placement, StudioProduct } from '../../data/types';
import { BRAND } from '../../config/brand';
import { Link } from '../../router';
import { toast, unitsStore, useStore } from '../../state/store';
import { formatDimensions, formatLength, parseLength, toInputValue, type Dimensions, type UnitSystem } from '../../utils/units';
import { formatBytes } from '../../utils/format';
import { assetUrl } from '../../utils/assets';
import { deleteStudioProduct, getStudioModel, saveStudioProduct } from '../../studio/studioStore';
import {
  ACCEPTED_FILES,
  FILE_UNITS,
  IDENTITY_ROTATION,
  buildStudioModel,
  exportStudioGLB,
  guessFileUnit,
  importModelFiles,
  renderStudioThumbnail,
  turn,
  type ImportedModel,
  type QuarterRotation,
} from '../../studio/studioImport';
import { ProductViewer } from '../../three/viewer';
import { buildProductModel, type BuiltModel } from '../../three/modelFactory';
import { exportUSDZ } from '../../ar/quicklook';
import { useDocumentTitle, useStudioProducts } from '../hooks';
import { Icon } from '../components/Icon';
import { Modal } from '../components/Modal';

const SAMPLE = { url: 'models/oslo-lounge-chair.glb', name: 'Sample lounge chair' };
const MIN_SIZE = 0.01;
const MAX_SIZE = 20;

type Axis = 'width' | 'height' | 'depth';
const AXIS_INDEX: Record<Axis, 0 | 1 | 2> = { width: 0, height: 1, depth: 2 };

function slug(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'item'
  );
}

function randomId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export default function StudioPage() {
  useDocumentTitle(`Studio · ${BRAND.name}`);
  const units = useStore(unitsStore);
  const myProducts = useStudioProducts();

  const [imported, setImported] = useState<ImportedModel | null>(null);
  const [importKey, setImportKey] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rotation, setRotation] = useState<QuarterRotation>(IDENTITY_ROTATION);
  const [scale, setScale] = useState<[number, number, number]>([1, 1, 1]);
  const [lock, setLock] = useState(true);
  const [placement, setPlacement] = useState<Placement>('floor');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<CategoryId>('sofas');
  const [price, setPrice] = useState('');
  const [description, setDescription] = useState('');
  const [justSaved, setJustSaved] = useState<StudioProduct | null>(null);

  const build = useMemo(
    () => (imported ? buildStudioModel(imported, { rotation, scale, placement }) : null),
    [imported, rotation, scale, placement],
  );
  const dims = build?.model.dimensions ?? null;
  const unitGuess = build && scale.every((s) => s === 1) ? guessFileUnit(build.base) : null;

  const load = async (files: File[], label?: string) => {
    if (!files.length) return;
    setError(null);
    setJustSaved(null);
    setBusy('Reading your model…');
    try {
      const model = await importModelFiles(files);
      setImported(model);
      setImportKey((k) => k + 1);
      setRotation(IDENTITY_ROTATION);
      setScale([1, 1, 1]);
      setLock(true);
      setPlacement('floor');
      setName(label ?? model.fileName.replace(/\.(glb|gltf)$/i, '').replace(/[-_]+/g, ' '));
    } catch (err) {
      console.error(err);
      setError((err as Error).message || 'That file could not be read.');
    } finally {
      setBusy(null);
    }
  };

  const loadSample = async () => {
    setBusy('Loading the sample…');
    try {
      const res = await fetch(assetUrl(SAMPLE.url));
      if (!res.ok) throw new Error('Sample not found');
      const file = new File([await res.blob()], 'sample-lounge-chair.glb', { type: 'model/gltf-binary' });
      await load([file], SAMPLE.name);
      setCategory('armchairs');
    } catch (err) {
      setBusy(null);
      setError((err as Error).message);
    }
  };

  const rotate = (axis: 'x' | 'y' | 'z', q: number) => {
    setRotation((r) => turn(r, axis, q));
    // A stretch belongs to the old axes: fall back to the same overall size, uniform.
    setScale((s) => {
      if (s[0] === s[1] && s[1] === s[2]) return s;
      const u = Math.cbrt(s[0] * s[1] * s[2]);
      return [u, u, u];
    });
  };

  const setSize = (axis: Axis, meters: number) => {
    if (!build) return;
    const base = build.base[axis];
    if (base <= 0) return;
    const factor = meters / base;
    if (lock) setScale([factor, factor, factor]);
    else
      setScale((s) => {
        const next = [...s] as [number, number, number];
        next[AXIS_INDEX[axis]] = factor;
        return next;
      });
  };

  const applyUnit = (factor: number) => setScale([factor, factor, factor]);

  const reset = () => {
    setImported(null);
    setError(null);
    setName('');
    setPrice('');
    setDescription('');
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!build || !dims) return;
    const productName = name.trim();
    if (!productName) {
      toast('Give the product a name');
      return;
    }
    const largest = Math.max(dims.width, dims.height, dims.depth);
    if (largest > MAX_SIZE || Math.min(dims.width, dims.height, dims.depth) <= 0) {
      toast('Set the real size first: this is bigger than a room.');
      return;
    }
    setBusy('Saving…');
    try {
      const glb = await exportStudioGLB(build.model.object);
      const thumbnail = renderStudioThumbnail(build.model);
      const product: StudioProduct = {
        kind: 'studio',
        id: `my-${slug(productName)}-${randomId().slice(0, 6)}`,
        studioId: randomId(),
        name: productName,
        category,
        price: Math.max(0, Math.round(Number(price.replace(/[^\d.]/g, '')) || 0)),
        placement,
        description: description.trim() || 'Added in the Studio. Shown in your room at its exact real size.',
        highlights: [`Real size: ${formatDimensions(dims, units)}`],
        thumbnail,
        dimensions: dims,
      };
      await saveStudioProduct(product, glb);
      setJustSaved(product);
      reset();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      console.error(err);
      toast(`Couldn’t save: ${(err as Error).message}`, 5000);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="container page">
      <h1>Studio</h1>
      <p className="page__lead">
        Add your own furniture. Upload a 3D model, tell us one real measurement, and it becomes a product people can place in their
        room at exactly that size.
      </p>

      {justSaved && (
        <div className="notice notice--success" role="status" style={{ marginBottom: 20 }}>
          <strong>{justSaved.name}</strong> is ready.{' '}
          <Link to={`/p/${justSaved.id}`}>Open its page and view it in your room →</Link>
        </div>
      )}

      <div className="studio">
        <div>
          {imported && build ? (
            <StudioViewer model={build.model} resetKey={importKey} units={units} />
          ) : (
            <DropZone onFiles={(f) => void load(f)} onSample={() => void loadSample()} busy={busy} />
          )}
          {error && (
            <div className="notice" role="alert" style={{ marginTop: 12 }}>
              {error}
            </div>
          )}
        </div>

        <div className="studio-steps">
          {imported && build && dims ? (
            <form className="studio-steps" onSubmit={save}>
              <section className="panel" aria-labelledby="st-file">
                <h2 id="st-file">1. Your model</h2>
                <dl className="kv">
                  <dt>File</dt>
                  <dd>
                    {imported.fileName} · {formatBytes(imported.bytes)}
                  </dd>
                  <dt>Detail</dt>
                  <dd>
                    {imported.triangles.toLocaleString()} triangles · {imported.materials} materials · {imported.textures} textures
                  </dd>
                </dl>
                {imported.warnings.map((w) => (
                  <p key={w} className="notice notice--info" style={{ marginTop: 10 }}>
                    {w}
                  </p>
                ))}
                <div className="btn-row" style={{ marginTop: 12 }}>
                  <button type="button" className="btn btn--sm btn--ghost" onClick={reset}>
                    <Icon name="upload" /> Use another file
                  </button>
                </div>
              </section>

              <section className="panel" aria-labelledby="st-orient">
                <h2 id="st-orient">2. Face it the right way</h2>
                <p className="tip" style={{ marginTop: 0 }}>
                  The arrow on the floor points out of the front. Turn the model until its front faces the arrow and its base is on the
                  floor.
                </p>
                <div className="btn-row">
                  <button type="button" className="btn btn--sm" onClick={() => rotate('y', 1)}>
                    <Icon name="rotateLeft" /> Turn left
                  </button>
                  <button type="button" className="btn btn--sm" onClick={() => rotate('y', -1)}>
                    <Icon name="rotateRight" /> Turn right
                  </button>
                  <button type="button" className="btn btn--sm" onClick={() => rotate('x', 1)}>
                    Tip forward
                  </button>
                  <button type="button" className="btn btn--sm" onClick={() => rotate('z', 1)}>
                    Roll sideways
                  </button>
                  <button type="button" className="btn btn--sm btn--ghost" onClick={() => setRotation(IDENTITY_ROTATION)}>
                    <Icon name="reset" /> Reset
                  </button>
                </div>
                <fieldset className="radio-row" style={{ border: 0, padding: 0, margin: '14px 0 0' }}>
                  <legend className="tip" style={{ margin: '0 0 6px' }}>
                    Where does it go?
                  </legend>
                  {(['floor', 'wall'] as const).map((p) => (
                    <label key={p}>
                      <input type="radio" name="placement" checked={placement === p} onChange={() => setPlacement(p)} />
                      {p === 'floor' ? 'On the floor or a table' : 'On a wall (mirrors, art, shelves)'}
                    </label>
                  ))}
                </fieldset>
              </section>

              <section className="panel" aria-labelledby="st-size">
                <h2 id="st-size">3. Set its real size</h2>
                {unitGuess ? (
                  <div className="notice" style={{ marginBottom: 12 }}>
                    As saved, this model is <strong>{formatLength(Math.max(dims.width, dims.height, dims.depth), units)}</strong> across,
                    which is not furniture-sized. It was probably made in {unitGuess.label}.
                    <div className="btn-row" style={{ marginTop: 8 }}>
                      {FILE_UNITS.filter((u) => u.id !== 'm').map((u) => (
                        <button
                          key={u.id}
                          type="button"
                          className={`btn btn--sm${u.id === unitGuess.id ? ' btn--primary' : ''}`}
                          onClick={() => applyUnit(u.factor)}
                        >
                          It’s in {u.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="tip" style={{ marginTop: 0 }}>
                    Measure the real piece (or copy it from the spec sheet) and type any one dimension. The rest follow.
                  </p>
                )}
                <SizeFields dims={dims} units={units} onCommit={setSize} />
                <label className="check-row">
                  <input type="checkbox" checked={lock} onChange={(e) => setLock(e.target.checked)} />
                  Keep proportions <span className="tip">(untick to stretch one side only)</span>
                </label>
                {!lock && scale.some((s) => Math.abs(s / scale[0] - 1) > 0.002) && (
                  <p className="notice notice--info" style={{ marginTop: 10 }}>
                    Stretched to exact measurements. Fine for small corrections. Large stretches distort the shape.
                  </p>
                )}
              </section>

              <section className="panel" aria-labelledby="st-details">
                <h2 id="st-details">4. Product details</h2>
                <div style={{ display: 'grid', gap: 10 }}>
                  <div className="field">
                    <label htmlFor="st-name">Name</label>
                    <input id="st-name" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div className="field">
                      <label htmlFor="st-cat">Category</label>
                      <select id="st-cat" value={category} onChange={(e) => setCategory(e.target.value as CategoryId)}>
                        {CATEGORIES.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="st-price">Price ({BRAND.currency}, optional)</label>
                      <input id="st-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0" />
                    </div>
                  </div>
                  <div className="field">
                    <label htmlFor="st-desc">Description (optional)</label>
                    <textarea id="st-desc" rows={3} maxLength={600} value={description} onChange={(e) => setDescription(e.target.value)} />
                  </div>
                </div>
              </section>

              <button type="submit" className="btn btn--accent btn--lg btn--block" disabled={!!busy} data-testid="studio-save">
                {busy ? busy : 'Save to my showroom'}
              </button>
              <p className="tip" style={{ margin: 0, textAlign: 'center' }}>
                Saved in this browser. Download the GLB or USDZ afterwards to put it on your own site.
              </p>
            </form>
          ) : (
            <StudioGuide />
          )}
        </div>
      </div>

      <MyProducts products={myProducts} units={units} />
    </div>
  );
}

// ── Upload ──────────────────────────────────────────────────────────────────

function DropZone({ onFiles, onSample, busy }: { onFiles: (files: File[]) => void; onSample: () => void; busy: string | null }) {
  const [over, setOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    onFiles([...e.dataTransfer.files]);
  };
  return (
    <div
      className="dropzone"
      data-over={over}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
      data-testid="dropzone"
    >
      {busy ? (
        <>
          <div className="spinner spinner--dark" />
          <p>{busy}</p>
        </>
      ) : (
        <>
          <Icon name="cube" style={{ width: 44, height: 44, color: 'var(--accent)' }} />
          <strong style={{ fontSize: 18 }}>Drop a 3D model here</strong>
          <p>GLB, or glTF with its files. Up to about 50 MB.</p>
          <div className="btn-row" style={{ justifyContent: 'center' }}>
            <button type="button" className="btn btn--primary" onClick={() => inputRef.current?.click()}>
              <Icon name="upload" /> Choose file
            </button>
            <button type="button" className="btn btn--ghost" onClick={onSample}>
              Try a sample
            </button>
          </div>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPTED_FILES}
            multiple
            hidden
            data-testid="studio-file"
            onChange={(e) => {
              onFiles([...(e.target.files ?? [])]);
              e.target.value = '';
            }}
          />
        </>
      )}
    </div>
  );
}

function StudioGuide() {
  return (
    <section className="panel prose" aria-labelledby="guide-title" style={{ maxWidth: 'none' }}>
      <h2 id="guide-title" style={{ marginTop: 0 }}>
        No 3D model yet?
      </h2>
      <p>Any of these gives you a file that works here:</p>
      <ul>
        <li>
          <strong>Scan it with a phone.</strong> 3D scanning apps (Polycam, Scaniverse, KIRI Engine, RealityScan and similar) turn a
          walk-around video or photos into a model. Export as GLB. iPhones with LiDAR give the best results.
        </li>
        <li>
          <strong>Generate it from photos with AI.</strong> Image-to-3D services (Meshy, Tripo, Rodin and others) make a model from one
          or a few product photos. They don’t know the real size, so set it here.
        </li>
        <li>
          <strong>Ask your manufacturer or a 3D artist.</strong> Most furniture is designed in CAD. Ask for a glTF/GLB export, or
          convert it in Blender (File → Export → glTF 2.0).
        </li>
      </ul>
      <h3 style={{ fontSize: 15, margin: '16px 0 6px' }}>For smooth AR on every phone</h3>
      <ul>
        <li>Under 200,000 triangles and textures at 2048 px or less.</li>
        <li>Real materials (PBR), no baked-in floor or background.</li>
        <li>One product per file.</li>
      </ul>
    </section>
  );
}

// ── Size fields ─────────────────────────────────────────────────────────────

function SizeFields({ dims, units, onCommit }: { dims: Dimensions; units: UnitSystem; onCommit: (axis: Axis, meters: number) => void }) {
  const unit = units === 'metric' ? 'cm' : 'in';
  const shown = (a: Axis) => toInputValue(dims[a], units);
  const [draft, setDraft] = useState<Record<Axis, string>>({ width: shown('width'), height: shown('height'), depth: shown('depth') });

  // Show the new values whenever the model's size or the unit system changes.
  useEffect(() => {
    setDraft({ width: toInputValue(dims.width, units), height: toInputValue(dims.height, units), depth: toInputValue(dims.depth, units) });
  }, [dims.width, dims.height, dims.depth, units]);

  const commit = (a: Axis) => {
    const meters = parseLength(draft[a], units);
    if (meters == null || meters < MIN_SIZE || meters > MAX_SIZE) {
      if (draft[a] !== shown(a)) toast(`Enter a size between 1 cm and 20 m, like ${units === 'metric' ? '220' : '86'} or 2.2m`);
      setDraft((d) => ({ ...d, [a]: shown(a) }));
      return;
    }
    if (Math.abs(meters - dims[a]) > 0.0004) onCommit(a, meters);
  };

  return (
    <div className="studio-size-grid">
      {(['width', 'depth', 'height'] as const).map((a) => (
        <div className="field" key={a}>
          <label htmlFor={`st-${a}`}>
            {a === 'width' ? 'Width' : a === 'depth' ? 'Depth' : 'Height'} ({unit})
          </label>
          <input
            id={`st-${a}`}
            inputMode="decimal"
            autoComplete="off"
            value={draft[a]}
            data-testid={`studio-${a}`}
            onChange={(e) => setDraft((d) => ({ ...d, [a]: e.target.value }))}
            onBlur={() => commit(a)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commit(a);
              }
            }}
          />
        </div>
      ))}
    </div>
  );
}

// ── Live preview ────────────────────────────────────────────────────────────

function createFrontMarker(): { group: THREE.Group; dispose: () => void } {
  const shape = new THREE.Shape();
  shape.moveTo(-0.12, 0);
  shape.lineTo(0.12, 0);
  shape.lineTo(0.12, 0.55);
  shape.lineTo(0.35, 0.55);
  shape.lineTo(0, 1);
  shape.lineTo(-0.35, 0.55);
  shape.lineTo(-0.12, 0.55);
  shape.closePath();
  // Shape +Y → world +Z, lying on the floor.
  const geometry = new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({ color: '#b4583a', side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthWrite: false });
  const arrow = new THREE.Mesh(geometry, material);
  arrow.renderOrder = 2;
  const el = document.createElement('div');
  el.className = 'front-label';
  el.textContent = 'Front';
  const label = new CSS2DObject(el);
  label.position.set(0, 0, 1.25);
  const group = new THREE.Group();
  group.add(arrow, label);
  return {
    group,
    dispose: () => {
      geometry.dispose();
      material.dispose();
      el.remove();
    },
  };
}

function StudioViewer({ model, resetKey, units }: { model: BuiltModel; resetKey: number; units: UnitSystem }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<ProductViewer | null>(null);
  const markerRef = useRef<ReturnType<typeof createFrontMarker> | null>(null);
  const shownKey = useRef(-1);
  const [showDims, setShowDims] = useState(true);
  const [showFigure, setShowFigure] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!hostRef.current) return;
    let viewer: ProductViewer;
    try {
      viewer = new ProductViewer(hostRef.current, { controls: true, padding: 0.22 });
    } catch {
      setFailed(true);
      return;
    }
    const marker = createFrontMarker();
    viewer.scene.add(marker.group);
    viewerRef.current = viewer;
    markerRef.current = marker;
    return () => {
      viewer.dispose();
      marker.dispose();
      viewerRef.current = null;
      markerRef.current = null;
      shownKey.current = -1;
    };
  }, []);

  useEffect(() => {
    const viewer = viewerRef.current;
    const marker = markerRef.current;
    if (!viewer || !marker) return;
    viewer.setModel(model, { keepView: shownKey.current === resetKey });
    shownKey.current = resetKey;
    const d = model.dimensions;
    const size = Math.min(0.45, Math.max(0.1, Math.max(d.width, d.depth) * 0.2));
    marker.group.visible = model.placement === 'floor';
    marker.group.scale.setScalar(size);
    marker.group.position.set(0, 0.002, d.depth / 2 + size * 0.25);
    viewer.invalidate();
  }, [model, resetKey]);

  useEffect(() => viewerRef.current?.setUnits(units), [units]);
  useEffect(() => viewerRef.current?.setDimensionsVisible(showDims), [showDims]);
  useEffect(() => viewerRef.current?.setFigureVisible(showFigure), [showFigure]);

  return (
    <div className="viewer-box" data-testid="studio-viewer">
      <div ref={hostRef} style={{ position: 'absolute', inset: 0 }} />
      {failed && (
        <div className="viewer-box__loading">
          <p className="tip">3D preview isn’t available in this browser (WebGL is off).</p>
        </div>
      )}
      <div className="viewer-truesize">
        <Icon name="ruler" /> {formatDimensions(model.dimensions, units)}
      </div>
      <div className="viewer-toolbar">
        <button type="button" className="icon-btn" aria-pressed={showDims} onClick={() => setShowDims((v) => !v)} aria-label="Show dimensions" title="Dimensions">
          <Icon name="dims" />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-pressed={showFigure}
          onClick={() => setShowFigure((v) => !v)}
          aria-label="Show a 175 cm person for scale"
          title="Person for scale (175 cm)"
        >
          <Icon name="person" />
        </button>
        <button type="button" className="icon-btn" onClick={() => viewerRef.current?.resetView()} aria-label="Reset view" title="Reset view">
          <Icon name="reset" />
        </button>
      </div>
      <div className="viewer-hint">
        <Icon name="person" /> The person is 175 cm tall. Does the size look right?
      </div>
    </div>
  );
}

// ── Saved products ──────────────────────────────────────────────────────────

function MyProducts({ products, units }: { products: StudioProduct[]; units: UnitSystem }) {
  const [embedFor, setEmbedFor] = useState<StudioProduct | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  if (!products.length) return null;

  const downloadGLB = async (p: StudioProduct) => {
    const glb = await getStudioModel(p.studioId);
    if (!glb) return toast('This model is no longer stored here.');
    downloadBlob(new Blob([glb], { type: 'model/gltf-binary' }), `${slug(p.name)}.glb`);
  };

  const downloadUSDZ = async (p: StudioProduct) => {
    setWorking(p.id);
    try {
      const built = await buildProductModel(p);
      try {
        const blob = await exportUSDZ(`studio:${p.studioId}`, async () => built.object, p.placement);
        downloadBlob(blob, `${slug(p.name)}.usdz`);
      } finally {
        built.dispose();
      }
    } catch (err) {
      toast(`Couldn’t make the USDZ: ${(err as Error).message}`);
    } finally {
      setWorking(null);
    }
  };

  const remove = async (p: StudioProduct) => {
    if (!window.confirm(`Delete “${p.name}” from this browser?`)) return;
    await deleteStudioProduct(p);
    toast('Deleted');
  };

  return (
    <section aria-labelledby="my-title" style={{ marginTop: 40 }}>
      <h2 id="my-title" style={{ fontSize: 22, marginBottom: 12 }}>
        My products
      </h2>
      <div className="my-products">
        {products.map((p) => (
          <div className="my-product" key={p.id} data-testid="my-product">
            {p.thumbnail ? <img src={p.thumbnail} alt="" /> : <div style={{ width: 56, height: 56 }} />}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="my-product__name">{p.name}</div>
              <div className="my-product__meta">
                {formatDimensions(p.dimensions, units)} · {p.placement === 'wall' ? 'wall' : 'floor'}
              </div>
            </div>
            <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
              <Link to={`/p/${p.id}`} className="btn btn--sm btn--primary">
                <Icon name="ar" /> View
              </Link>
              <button type="button" className="btn btn--sm btn--ghost" onClick={() => void downloadGLB(p)} title="Download GLB (Android, web, Scene Viewer)">
                <Icon name="download" /> GLB
              </button>
              <button
                type="button"
                className="btn btn--sm btn--ghost"
                onClick={() => void downloadUSDZ(p)}
                disabled={working === p.id}
                title="Download USDZ (iPhone AR Quick Look)"
              >
                <Icon name="download" /> {working === p.id ? '…' : 'USDZ'}
              </button>
              <button type="button" className="btn btn--sm btn--ghost" onClick={() => setEmbedFor(p)} title="Put it on your website">
                <Icon name="code" /> Use on my site
              </button>
              <button type="button" className="btn btn--sm btn--ghost" onClick={() => void remove(p)} aria-label={`Delete ${p.name}`}>
                <Icon name="trash" />
              </button>
            </div>
          </div>
        ))}
      </div>
      {embedFor && <PublishHelp product={embedFor} onClose={() => setEmbedFor(null)} />}
    </section>
  );
}

function PublishHelp({ product, onClose }: { product: StudioProduct; onClose: () => void }) {
  const file = slug(product.name);
  const snippet = `<!-- iPhone & iPad: AR Quick Look, true size (scaling off) -->
<a rel="ar" href="/ar/${file}.usdz#allowsContentScaling=0">
  <img src="/ar/${file}.jpg" alt="${product.name}: view in your room">
</a>

<!-- Android: Google Scene Viewer, true size -->
<a href="intent://arvr.google.com/scene-viewer/1.0?file=https://YOUR-SITE/ar/${file}.glb&mode=ar_preferred&resizable=false#Intent;scheme=https;package=com.google.android.googlequicksearchbox;action=android.intent.action.VIEW;end;">
  View in your room
</a>`;
  return (
    <Modal title="Use it on your own website" onClose={onClose}>
      <p>
        Studio products are stored in this browser. To show <strong>{product.name}</strong> in AR on any website, download both files,
        upload them to your site (for example to an <code>/ar/</code> folder), and link to them:
      </p>
      <pre>{snippet}</pre>
      <p className="tip">
        Or add it to this showroom’s catalogue for everyone: put the GLB in <code>public/models</code> and add an entry to{' '}
        <code>src/data/customProducts.ts</code> (steps in the README).
      </p>
    </Modal>
  );
}
