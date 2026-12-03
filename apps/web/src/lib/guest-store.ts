import { useCallback, useSyncExternalStore } from 'react';
import { randomId, storage } from './storage';

/** A stable, anonymous id for this phone. Lets the server tell "my orders" from the rest of the table's. */
export function deviceId(): string {
  let id = storage.get<string>('tf.device');
  if (!id || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
    id = randomId(24);
    storage.set('tf.device', id);
  }
  return id;
}

export interface GuestAuth {
  token: string;
  sessionId: string;
  savedAt: number;
}

const authKey = (qrToken: string) => `tf.guest.${qrToken}`;
export const loadGuestAuth = (qrToken: string) => storage.get<GuestAuth>(authKey(qrToken));
export const saveGuestAuth = (qrToken: string, auth: GuestAuth) => {
  storage.set(authKey(qrToken), auth);
  storage.set('tf.lastTable', qrToken);
};
export const clearGuestAuth = (qrToken: string) => storage.remove(authKey(qrToken));
/** The table this phone last scanned: the payment return page uses it to find its way back. */
export const lastTable = () => storage.get<string>('tf.lastTable');

export const loadGuestName = () => storage.get<string>('tf.guestName') ?? '';
export const saveGuestName = (name: string) => storage.set('tf.guestName', name.trim().slice(0, 40));

// ── Cart ─────────────────────────────────────────────────────────────────────

export interface CartLine {
  /** Same item with the same options and note merges into one line. */
  key: string;
  menuItemId: string;
  quantity: number;
  optionIds: string[];
  note?: string;
}

const cartKey = (sessionId: string) => `tf.cart.${sessionId}`;
const listeners = new Set<() => void>();
const cache = new Map<string, CartLine[]>();
const EMPTY: CartLine[] = [];

function readCart(sessionId: string): CartLine[] {
  if (!cache.has(sessionId)) cache.set(sessionId, storage.get<CartLine[]>(cartKey(sessionId)) ?? EMPTY);
  return cache.get(sessionId)!;
}

function writeCart(sessionId: string, lines: CartLine[]) {
  cache.set(sessionId, lines);
  if (lines.length) storage.set(cartKey(sessionId), lines);
  else storage.remove(cartKey(sessionId));
  listeners.forEach((l) => l());
}

export const lineKey = (menuItemId: string, optionIds: string[], note?: string) =>
  [menuItemId, [...optionIds].sort().join(','), (note ?? '').trim().toLowerCase()].join('|');

/** The cart lives per dining session in localStorage, so a refresh or a dropped connection never loses it. */
export function useCart(sessionId: string | undefined) {
  const lines = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => (sessionId ? readCart(sessionId) : EMPTY),
  );

  const update = useCallback(
    (fn: (lines: CartLine[]) => CartLine[]) => {
      if (sessionId)
        writeCart(
          sessionId,
          fn(readCart(sessionId)).filter((l) => l.quantity > 0),
        );
    },
    [sessionId],
  );

  const add = useCallback(
    (line: Omit<CartLine, 'key'>) =>
      update((ls) => {
        const key = lineKey(line.menuItemId, line.optionIds, line.note);
        const hit = ls.find((l) => l.key === key);
        return hit
          ? ls.map((l) => (l.key === key ? { ...l, quantity: Math.min(50, l.quantity + line.quantity) } : l))
          : [...ls, { ...line, note: line.note?.trim() || undefined, key }];
      }),
    [update],
  );
  const setQuantity = useCallback(
    (key: string, quantity: number) =>
      update((ls) => ls.map((l) => (l.key === key ? { ...l, quantity: Math.min(50, quantity) } : l))),
    [update],
  );
  const remove = useCallback(
    (keys: string[]) => update((ls) => ls.filter((l) => !keys.includes(l.key))),
    [update],
  );
  const clear = useCallback(() => update(() => []), [update]);

  return { lines, add, setQuantity, remove, clear };
}

/**
 * One idempotency key per checkout attempt, persisted until the server accepts the order.
 * If the response is lost and the guest taps again, the server replays the first order instead of cooking it twice.
 */
export const pendingOrderKey = {
  get(sessionId: string): string {
    const key = `tf.idem.${sessionId}`;
    let v = storage.get<string>(key);
    if (!v) {
      v = randomId(32);
      storage.set(key, v);
    }
    return v;
  },
  clear(sessionId: string) {
    storage.remove(`tf.idem.${sessionId}`);
  },
};
