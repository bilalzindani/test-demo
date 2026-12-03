import type { Placement, Product, Selection } from '../data/types';
import type { Dimensions } from '../utils/units';
import { createStore } from '../state/store';

export type ARPhase =
  /** Session starting / camera opening. */
  | 'starting'
  /** Looking for a floor or wall. */
  | 'scanning'
  /** A surface is found: the item follows the reticle until the shopper places it. */
  | 'placing'
  /** At least one item is placed; move/rotate/measure. */
  | 'placed';

export interface ARItemInfo {
  uid: number;
  productId: string;
  name: string;
  thumbnail: string | null;
  dimensions: Dimensions;
  placement: Placement;
  detail: string;
}

export interface ARState {
  active: boolean;
  phase: ARPhase;
  /** A model is being loaded/built. */
  loading: boolean;
  /** The reticle is on a usable surface right now. */
  surfaceFound: boolean;
  /** What the pending item needs: a floor or a wall. */
  want: Placement;
  tracking: 'normal' | 'limited' | 'lost';
  /** Light estimation from the camera is active (realistic brightness/colour). */
  realLight: boolean;
  items: ARItemInfo[];
  selected: number | null;
  /** An item waiting to be placed (follows the reticle). */
  pending: ARItemInfo | null;
  showDims: boolean;
  measuring: boolean;
  measure: { points: number; distance: number | null };
  sheetOpen: boolean;
  /** Short hint, e.g. "Size is locked to the real size". */
  hint: string | null;
  error: string | null;
}

export const INITIAL_AR_STATE: ARState = {
  active: false,
  phase: 'starting',
  loading: false,
  surfaceFound: false,
  want: 'floor',
  tracking: 'normal',
  realLight: false,
  items: [],
  selected: null,
  pending: null,
  showDims: true,
  measuring: false,
  measure: { points: 0, distance: null },
  sheetOpen: false,
  hint: null,
  error: null,
};

export const arStore = createStore<ARState>(INITIAL_AR_STATE);

export function patchAR(patch: Partial<ARState>): void {
  arStore.set((s) => ({ ...s, ...patch }));
}

let hintTimer: ReturnType<typeof setTimeout> | undefined;
export function showARHint(text: string, ms = 2400): void {
  patchAR({ hint: text });
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => patchAR({ hint: null }), ms);
}

/** DOM elements the AR session renders into (registered by <ARHost/>). */
export interface AROverlayElements {
  root: HTMLElement;
  gestures: HTMLElement;
  labels: HTMLElement;
}

let overlay: AROverlayElements | null = null;
export function registerAROverlay(el: AROverlayElements | null): void {
  overlay = el;
}
export function getAROverlay(): AROverlayElements | null {
  return overlay;
}

/**
 * What the AR overlay can ask the running AR session to do. The overlay only talks to this
 * interface, so the three.js engine stays out of the main bundle until AR actually starts.
 */
export interface ARController {
  addProduct(product: Product, selection: Selection): Promise<void>;
  place(): void;
  cancelPending(): void;
  pickUpSelected(): void;
  rotateSelected(degrees: number): void;
  duplicateSelected(): void;
  deleteSelected(): void;
  selectByUid(uid: number): void;
  setDimensionsVisible(on: boolean): void;
  setMeasuring(on: boolean): void;
  addMeasurePoint(): void;
  clearMeasure(): void;
  end(): void;
}

let controller: ARController | null = null;
export function setARController(c: ARController | null): void {
  controller = c;
}
export function getARController(): ARController | null {
  return controller;
}
