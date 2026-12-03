import { can, type Role } from './roles';

export const ORDER_STATUSES = ['PLACED', 'PREPARING', 'READY', 'SERVED', 'REJECTED', 'CANCELLED'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Orders the kitchen and floor still have to act on. */
export const ACTIVE_ORDER_STATUSES: readonly OrderStatus[] = ['PLACED', 'PREPARING', 'READY'];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PLACED: 'Sent to kitchen',
  PREPARING: 'Being prepared',
  READY: 'Ready to serve',
  SERVED: 'Served',
  REJECTED: 'Declined by kitchen',
  CANCELLED: 'Cancelled',
};

export type Actor = { kind: 'guest'; ownsOrder: boolean } | { kind: 'staff'; role: Role };

type Rule = (actor: Actor) => boolean;

const staffWith =
  (permission: Parameters<typeof can>[1]): Rule =>
  (actor) =>
    actor.kind === 'staff' && can(actor.role, permission);

/** Every legal edge of the order state machine (plan.md §5) with who may take it. */
const TRANSITIONS: Partial<Record<OrderStatus, Partial<Record<OrderStatus, Rule>>>> = {
  PLACED: {
    PREPARING: staffWith('kds.operate'),
    REJECTED: staffWith('kds.operate'),
    // The guest who placed it can take it back until the kitchen picks it up; floor staff can too.
    CANCELLED: (a) =>
      a.kind === 'guest' ? a.ownsOrder : can(a.role, 'requests.handle') || can(a.role, 'orders.cancel'),
  },
  PREPARING: {
    READY: staffWith('kds.operate'),
    CANCELLED: staffWith('orders.cancel'),
  },
  READY: {
    SERVED: staffWith('orders.serve'),
    CANCELLED: staffWith('orders.cancel'),
  },
};

export function isLegalTransition(from: OrderStatus, to: OrderStatus): boolean {
  return Boolean(TRANSITIONS[from]?.[to]);
}

export function canTransition(from: OrderStatus, to: OrderStatus, actor: Actor): boolean {
  const rule = TRANSITIONS[from]?.[to];
  return rule ? rule(actor) : false;
}

/** Next statuses available to an actor, in display order. */
export function nextStatuses(from: OrderStatus, actor: Actor): OrderStatus[] {
  return ORDER_STATUSES.filter((to) => canTransition(from, to, actor));
}

/** Which timestamp column a transition stamps. */
export function timestampFor(to: OrderStatus): 'acceptedAt' | 'readyAt' | 'servedAt' | 'cancelledAt' | null {
  switch (to) {
    case 'PREPARING':
      return 'acceptedAt';
    case 'READY':
      return 'readyAt';
    case 'SERVED':
      return 'servedAt';
    case 'REJECTED':
    case 'CANCELLED':
      return 'cancelledAt';
    default:
      return null;
  }
}
