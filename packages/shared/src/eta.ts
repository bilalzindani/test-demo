/** Extra minutes per order already cooking, and the cap on that load penalty. */
export const ETA_LOAD_MINUTES_PER_ORDER = 2;
export const ETA_LOAD_CAP_MINUTES = 30;
export const ETA_FALLBACK_MINUTES = 15;

/**
 * Suggested wait for a new order: the slowest dish sets the floor,
 * and every order already in the kitchen adds a little (capped).
 */
export function suggestEta(prepMinutes: number[], ordersPreparing: number): number {
  const slowest = prepMinutes.length ? Math.max(...prepMinutes) : ETA_FALLBACK_MINUTES;
  const load = Math.min(Math.max(ordersPreparing, 0) * ETA_LOAD_MINUTES_PER_ORDER, ETA_LOAD_CAP_MINUTES);
  return Math.max(1, Math.round(slowest + load));
}

/** Remaining whole minutes until `acceptedAt + etaMinutes`, never negative. */
export function minutesRemaining(
  acceptedAt: Date | string,
  etaMinutes: number,
  now: Date = new Date(),
): number {
  const due = new Date(acceptedAt).getTime() + etaMinutes * 60_000;
  return Math.max(0, Math.ceil((due - now.getTime()) / 60_000));
}
