import { useSyncExternalStore } from 'react';
import { defaultUnitSystem, type UnitSystem } from '../utils/units';
import { BRAND } from '../config/brand';

export interface Store<T> {
  get(): T;
  set(next: T | ((prev: T) => T)): void;
  subscribe(listener: () => void): () => void;
}

export function createStore<T>(initial: T, persistKey?: string): Store<T> {
  let value = initial;
  if (persistKey) {
    try {
      const raw = localStorage.getItem(persistKey);
      if (raw != null) value = JSON.parse(raw) as T;
    } catch {
      /* private mode or corrupted value: keep default */
    }
  }
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next) {
      value = typeof next === 'function' ? (next as (p: T) => T)(value) : next;
      if (persistKey) {
        try {
          localStorage.setItem(persistKey, JSON.stringify(value));
        } catch {
          /* ignore quota errors */
        }
      }
      listeners.forEach((l) => l());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function useStore<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

const browserLocale = typeof navigator !== 'undefined' ? navigator.language : undefined;

export const unitsStore = createStore<UnitSystem>(defaultUnitSystem(BRAND.locale ?? browserLocale), 'roomora:units');

/** Saved ("favourite") product ids. */
export const savedStore = createStore<string[]>([], 'roomora:saved');

export function toggleSaved(id: string): boolean {
  let nowSaved = false;
  savedStore.set((prev) => {
    nowSaved = !prev.includes(id);
    return nowSaved ? [...prev, id] : prev.filter((x) => x !== id);
  });
  return nowSaved;
}

// ── Toasts ──────────────────────────────────────────────────────────────────
export interface Toast {
  id: number;
  text: string;
}
export const toastStore = createStore<Toast[]>([]);
let toastId = 0;

export function toast(text: string, ms = 2600): void {
  const id = ++toastId;
  toastStore.set((t) => [...t, { id, text }]);
  setTimeout(() => toastStore.set((t) => t.filter((x) => x.id !== id)), ms);
}
