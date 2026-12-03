import { useEffect, useRef, type ReactNode } from 'react';
import { arStore, getARController, patchAR, registerAROverlay, type ARState } from './arStore';
import { useStore, unitsStore } from '../state/store';
import { useAllProducts } from '../ui/hooks';
import { normalizeSelection } from '../data/madeToMeasure';
import { formatDimensions, formatDistance } from '../utils/units';
import { assetUrl } from '../utils/assets';
import { Icon } from '../ui/components/Icon';

/**
 * The AR camera screen's UI. It is the WebXR DOM-overlay root, so it is always mounted (hidden
 * until a session starts) and the session renders the camera + furniture underneath it.
 */
export function ARHost() {
  const rootRef = useRef<HTMLDivElement>(null);
  const gesturesRef = useRef<HTMLDivElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const s = useStore(arStore);

  useEffect(() => {
    if (rootRef.current && gesturesRef.current && labelsRef.current) {
      registerAROverlay({ root: rootRef.current, gestures: gesturesRef.current, labels: labelsRef.current });
    }
    return () => registerAROverlay(null);
  }, []);

  const exp = getARController;

  return (
    <div className="ar-root" ref={rootRef} data-active={s.active ? 'true' : 'false'} aria-hidden={!s.active} data-testid="ar-root">
      <div className="ar-gesture-layer" ref={gesturesRef} data-testid="ar-gestures" />
      <div className="ar-labels" ref={labelsRef} />
      {s.active && (
        <>
          <div className="ar-top">
            <button type="button" className="ar-round" aria-label="Close AR" onClick={() => exp()?.end()}>
              <Icon name="close" />
            </button>
            <div className="ar-pill ar-pill--true" title="Pinch-to-resize is turned off so you always see the real size">
              <span className="dot" /> True size · 100%
            </div>
            <button
              type="button"
              className="ar-round"
              aria-pressed={s.showDims}
              aria-label="Show dimensions"
              onClick={() => exp()?.setDimensionsVisible(!s.showDims)}
            >
              <Icon name="dims" />
            </button>
          </div>
          <CenterMessage s={s} />
          <div className="ar-bottom">
            <BottomControls s={s} />
          </div>
          {s.sheetOpen && <AddSheet />}
        </>
      )}
    </div>
  );
}

function ScanAnimation() {
  return (
    <div className="ar-scan-anim" aria-hidden="true">
      <svg viewBox="0 0 92 92" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <ellipse cx="46" cy="72" rx="34" ry="9" strokeDasharray="4 6" opacity="0.8" />
        <rect x="33" y="12" width="26" height="46" rx="5" fill="rgba(255,255,255,0.15)" />
        <path d="M42 51h8" />
      </svg>
    </div>
  );
}

function CenterMessage({ s }: { s: ARState }) {
  let content: ReactNode = null;
  const want = s.pending?.placement ?? s.want;
  if (s.error) {
    content = (
      <div className="ar-message" role="alert" style={{ pointerEvents: 'auto' }}>
        {s.error}
        <small>
          <button type="button" className="btn btn--sm" style={{ marginTop: 8 }} onClick={() => patchAR({ error: null })}>
            OK
          </button>
        </small>
      </div>
    );
  } else if (s.phase === 'starting') {
    content = (
      <>
        <div className="spinner" />
        <div className="ar-message">Opening your camera…</div>
      </>
    );
  } else if (s.tracking === 'lost') {
    content = (
      <div className="ar-message">
        Lost track of the room
        <small>Move your phone slowly and make sure the room is well lit.</small>
      </div>
    );
  } else if (s.loading) {
    content = (
      <>
        <div className="spinner" />
        <div className="ar-message">Loading 3D model…</div>
      </>
    );
  } else if (s.measuring) {
    // Once both points are set the result speaks for itself (label in the room + pill below).
    content =
      s.measure.points < 2 ? (
        <div className="ar-message">
          {s.measure.points === 0 ? 'Aim the circle at where to measure from' : 'Now aim at the other end'}
          <small>Tap “Add point” or anywhere on the screen.</small>
        </div>
      ) : null;
  } else if (s.pending && !s.surfaceFound) {
    content = (
      <>
        <ScanAnimation />
        <div className="ar-message">
          {want === 'wall' ? 'Point your phone at the wall' : 'Point your phone at the floor'}
          <small>
            Move it slowly from side to side to find the {want === 'wall' ? 'wall' : 'floor'}. Bright rooms and textured surfaces work best.
          </small>
        </div>
      </>
    );
  }
  return (
    <div className="ar-center" aria-live="polite">
      {content}
      {s.hint && <div className="ar-message">{s.hint}</div>}
    </div>
  );
}

function BottomControls({ s }: { s: ARState }) {
  const units = useStore(unitsStore);
  const exp = getARController;
  const selected = s.items.find((i) => i.uid === s.selected) ?? null;

  if (s.phase === 'starting') return null;

  if (s.measuring) {
    return (
      <>
        {s.measure.distance != null && (
          <div className="ar-place-row">
            <div className="ar-pill" style={{ fontSize: 16 }}>
              <Icon name="ruler" /> {formatDistance(s.measure.distance, units)}
            </div>
          </div>
        )}
        <div className="ar-toolbar">
          <button type="button" className="ar-tool" onClick={() => exp()?.addMeasurePoint()} disabled={!s.surfaceFound}>
            <Icon name="plus" /> Add point
          </button>
          <button type="button" className="ar-tool" onClick={() => exp()?.clearMeasure()}>
            <Icon name="reset" /> Clear
          </button>
          <button type="button" className="ar-tool" aria-pressed="true" onClick={() => exp()?.setMeasuring(false)}>
            <Icon name="check" /> Done
          </button>
        </div>
      </>
    );
  }

  if (s.pending) {
    return (
      <>
        <div className="ar-place-row" style={{ gap: 10 }}>
          {s.items.length > 0 && (
            <button type="button" className="ar-round" aria-label="Cancel" onClick={() => exp()?.cancelPending()}>
              <Icon name="close" />
            </button>
          )}
          <button type="button" className="ar-place-btn" onClick={() => exp()?.place()} disabled={!s.surfaceFound || s.loading} data-testid="ar-place">
            <Icon name="check" /> Place {s.pending.name.split(' ').slice(0, 3).join(' ')}
          </button>
        </div>
        <p className="ar-cta__note" style={{ color: '#fff', textShadow: '0 1px 4px rgba(0,0,0,.6)' }}>
          {s.surfaceFound ? 'Or tap anywhere to place it' : ' '}
        </p>
      </>
    );
  }

  return (
    <>
      {selected && (
        <div className="ar-card" data-testid="ar-card">
          <div className="ar-card__head">
            {selected.thumbnail && <img src={assetUrl(selected.thumbnail)} alt="" />}
            <div style={{ minWidth: 0 }}>
              <div className="ar-card__title">{selected.name}</div>
              <div className="ar-card__sub">{formatDimensions(selected.dimensions, units)}</div>
            </div>
          </div>
          <div className="ar-card__actions">
            {selected.placement === 'floor' && (
              <>
                <button type="button" className="ar-action" onClick={() => exp()?.rotateSelected(45)}>
                  <Icon name="rotateLeft" /> Turn left
                </button>
                <button type="button" className="ar-action" onClick={() => exp()?.rotateSelected(-45)}>
                  <Icon name="rotateRight" /> Turn right
                </button>
              </>
            )}
            <button type="button" className="ar-action" onClick={() => exp()?.pickUpSelected()}>
              <Icon name="move" /> Move
            </button>
            <button type="button" className="ar-action" onClick={() => exp()?.duplicateSelected()}>
              <Icon name="duplicate" /> Copy
            </button>
            <button type="button" className="ar-action ar-action--danger" onClick={() => exp()?.deleteSelected()}>
              <Icon name="trash" /> Remove
            </button>
          </div>
        </div>
      )}
      {!selected && s.items.length > 0 && (
        <p className="ar-cta__note" style={{ color: '#fff', textShadow: '0 1px 4px rgba(0,0,0,.6)' }}>
          Tap a piece to select it · drag to move · twist with two fingers to turn
        </p>
      )}
      <div className="ar-toolbar">
        <button type="button" className="ar-tool" onClick={() => patchAR({ sheetOpen: true })}>
          <Icon name="plus" /> Add item
        </button>
        <button type="button" className="ar-tool" onClick={() => exp()?.setMeasuring(true)}>
          <Icon name="ruler" /> Measure
        </button>
      </div>
    </>
  );
}

function AddSheet() {
  const products = useAllProducts();
  const add = (id: string) => {
    const p = products.find((x) => x.id === id);
    if (!p) return;
    void getARController()?.addProduct(p, p.kind === 'configurable' ? normalizeSelection(p, {}) : {});
  };
  return (
    <div className="ar-sheet" role="dialog" aria-label="Add another item">
      <div className="ar-sheet__head">
        <h2>Add to your room</h2>
        <button type="button" className="icon-btn" aria-label="Close" onClick={() => patchAR({ sheetOpen: false })}>
          <Icon name="close" />
        </button>
      </div>
      <div className="ar-sheet__list">
        {products.map((p) => (
          <button type="button" key={p.id} className="ar-sheet__item" onClick={() => add(p.id)}>
            {p.thumbnail ? <img src={assetUrl(p.thumbnail)} alt="" loading="lazy" /> : <Icon name="cube" />}
            {p.name}
          </button>
        ))}
      </div>
    </div>
  );
}
