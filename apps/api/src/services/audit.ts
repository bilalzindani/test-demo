import type { DbOrTx } from '../db/client';
import { schema } from '../db/client';

export interface AuditEntry {
  restaurantId: string;
  userId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  data?: Record<string, unknown>;
}

/** Appends to the audit log. Call it inside the same transaction as the change it records. */
export async function audit(db: DbOrTx, entry: AuditEntry): Promise<void> {
  await db.insert(schema.auditLogs).values({
    restaurantId: entry.restaurantId,
    userId: entry.userId,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId ?? null,
    data: entry.data ?? {},
  });
}

/** Shallow diff of the keys that actually changed, for audit payloads. */
export function changedFields<T extends Record<string, unknown>>(
  before: T,
  patch: Partial<T>,
  mask: string[] = [],
) {
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const [key, to] of Object.entries(patch)) {
    if (to === undefined) continue;
    const from = before[key];
    if (JSON.stringify(from) !== JSON.stringify(to)) {
      changes[key] = mask.includes(key) ? { from: '••••', to: '••••' } : { from, to };
    }
  }
  return changes;
}
