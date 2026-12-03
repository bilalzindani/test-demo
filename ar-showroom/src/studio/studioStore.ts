import type { StudioProduct } from '../data/types';
import { createStore } from '../state/store';

/**
 * Products created in the Studio live in this browser (IndexedDB): metadata in one store, the
 * normalised true-scale GLB in another, so listing products never loads the 3D files.
 */
const DB_NAME = 'roomora-studio';
const META = 'meta';
const MODELS = 'models';

/** Bumped on every change so React views can refresh. */
export const studioRevision = createStore(0);

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('This browser cannot store models (no IndexedDB).'));
        return;
      }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: 'id' });
        if (!db.objectStoreNames.contains(MODELS)) db.createObjectStore(MODELS);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('Could not open the model database'));
    });
    dbPromise.catch(() => {
      dbPromise = null;
    });
  }
  return dbPromise;
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
  });
}

export async function listStudioProducts(): Promise<StudioProduct[]> {
  try {
    const db = await openDb();
    const all = await request(db.transaction(META).objectStore(META).getAll() as IDBRequest<(StudioProduct & { createdAt?: number })[]>);
    return all.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  } catch {
    return [];
  }
}

export async function getStudioProduct(id: string): Promise<StudioProduct | undefined> {
  const db = await openDb();
  return request(db.transaction(META).objectStore(META).get(id) as IDBRequest<StudioProduct | undefined>);
}

export async function getStudioModel(studioId: string): Promise<ArrayBuffer | undefined> {
  const db = await openDb();
  return request(db.transaction(MODELS).objectStore(MODELS).get(studioId) as IDBRequest<ArrayBuffer | undefined>);
}

export async function saveStudioProduct(product: StudioProduct, glb: ArrayBuffer): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([META, MODELS], 'readwrite');
  tx.objectStore(META).put({ ...product, createdAt: Date.now() });
  tx.objectStore(MODELS).put(glb, product.studioId);
  await done(tx);
  studioRevision.set((n) => n + 1);
}

export async function deleteStudioProduct(product: StudioProduct): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([META, MODELS], 'readwrite');
  tx.objectStore(META).delete(product.id);
  tx.objectStore(MODELS).delete(product.studioId);
  await done(tx);
  studioRevision.set((n) => n + 1);
}
