import { applyBps, assertMinor } from './money';
import type { OrderStatus } from './orders';

export interface LineInput {
  basePrice: number;
  optionDeltas: number[];
  quantity: number;
}

export interface LinePrice {
  unitPrice: number;
  lineTotal: number;
}

export function computeLinePrice({ basePrice, optionDeltas, quantity }: LineInput): LinePrice {
  assertMinor(basePrice, 'basePrice');
  optionDeltas.forEach((d) => assertMinor(d, 'optionDelta'));
  if (!Number.isInteger(quantity) || quantity < 1)
    throw new RangeError('quantity must be a positive integer');
  const unitPrice = basePrice + optionDeltas.reduce((a, b) => a + b, 0);
  if (unitPrice < 0) throw new RangeError('unit price cannot be negative');
  return { unitPrice, lineTotal: unitPrice * quantity };
}

/** Orders in these statuses never count towards a bill. */
export const NON_BILLABLE: ReadonlySet<OrderStatus> = new Set<OrderStatus>(['REJECTED', 'CANCELLED']);

export interface BillInput {
  orders: { status: OrderStatus; subtotal: number }[];
  payments: { status: string; amount: number; tip: number }[];
  taxBps: number;
  serviceBps: number;
}

export interface Bill {
  subtotal: number;
  serviceCharge: number;
  tax: number;
  total: number;
  paid: number;
  tips: number;
  balance: number;
}

/**
 * The single source of truth for bill maths (see plan.md §5).
 * Tax and service charge are both computed on the food subtotal; tips never reduce the balance.
 */
export function computeBill({ orders, payments, taxBps, serviceBps }: BillInput): Bill {
  const subtotal = orders.filter((o) => !NON_BILLABLE.has(o.status)).reduce((sum, o) => sum + o.subtotal, 0);
  const serviceCharge = applyBps(subtotal, serviceBps);
  const tax = applyBps(subtotal, taxBps);
  const total = subtotal + serviceCharge + tax;
  const succeeded = payments.filter((p) => p.status === 'SUCCEEDED');
  const paid = succeeded.reduce((sum, p) => sum + p.amount, 0);
  const tips = succeeded.reduce((sum, p) => sum + p.tip, 0);
  return { subtotal, serviceCharge, tax, total, paid, tips, balance: Math.max(total - paid, 0) };
}

/**
 * Splits `total` into `ways` integer shares that sum exactly to `total`.
 * The first `total % ways` shares get one extra minor unit.
 */
export function splitEqually(total: number, ways: number): number[] {
  assertMinor(total, 'total');
  if (!Number.isInteger(ways) || ways < 1) throw new RangeError('ways must be a positive integer');
  const base = Math.floor(total / ways);
  const remainder = total - base * ways;
  return Array.from({ length: ways }, (_, i) => base + (i < remainder ? 1 : 0));
}
