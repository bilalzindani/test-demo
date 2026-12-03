import {
  googleReviewUrl,
  type AdminTableDto,
  type OrderDto,
  type OrderItemDto,
  type PaymentDto,
  type PublicRestaurantDto,
  type RestaurantSettingsDto,
  type ReviewDto,
  type ServiceRequestDto,
  type SessionDto,
  type StaffUserDto,
  type TableDto,
} from '@tableflow/shared';
import type { AppContext, RestaurantRow, SessionRow, UserRow } from '../context';
import type { schema } from '../db/client';

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

export function toPublicRestaurant(r: RestaurantRow, ctx: AppContext): PublicRestaurantDto {
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    tagline: r.tagline,
    currency: r.currency,
    timezone: r.timezone,
    taxBps: r.taxBps,
    serviceBps: r.serviceBps,
    wifiSsid: r.wifiSsid,
    wifiPassword: r.wifiPassword,
    googleReviewUrl: r.googlePlaceId ? googleReviewUrl(r.googlePlaceId) : null,
    orderingEnabled: r.orderingEnabled,
    onlinePaymentsEnabled: ctx.payments !== null,
    brandColor: r.brandColor,
    logoUrl: r.logoUrl,
  };
}

export function toSettings(r: RestaurantRow, ctx: AppContext): RestaurantSettingsDto {
  return {
    ...toPublicRestaurant(r, ctx),
    googlePlaceId: r.googlePlaceId,
    whatsappTo: r.whatsappTo,
    reportTime: r.reportTime,
  };
}

type TableRow = typeof schema.diningTables.$inferSelect;

export const toTable = (t: TableRow): TableDto => ({
  id: t.id,
  label: t.label,
  area: t.area,
  seats: t.seats,
});

export const toAdminTable = (t: TableRow): AdminTableDto => ({
  ...toTable(t),
  qrToken: t.qrToken,
  isActive: t.isActive,
  sortOrder: t.sortOrder,
});

export const toSession = (s: SessionRow): SessionDto => ({
  id: s.id,
  status: s.status,
  tableId: s.tableId,
  openedAt: s.openedAt.toISOString(),
  closedAt: iso(s.closedAt),
});

type OrderRow = typeof schema.orders.$inferSelect;
type OrderItemRow = typeof schema.orderItems.$inferSelect;

export const toOrderItem = (i: OrderItemRow): OrderItemDto => ({
  id: i.id,
  menuItemId: i.menuItemId,
  name: i.name,
  station: i.station,
  quantity: i.quantity,
  unitPrice: i.unitPrice,
  lineTotal: i.lineTotal,
  modifiers: i.modifiers,
  note: i.note,
  prepared: i.prepared,
});

export function toOrder(
  o: OrderRow,
  items: OrderItemRow[],
  tableLabel: string,
  viewerDeviceId?: string,
): OrderDto {
  return {
    id: o.id,
    number: o.number,
    status: o.status,
    sessionId: o.sessionId,
    tableId: o.tableId,
    tableLabel,
    guestName: o.guestName,
    ...(viewerDeviceId !== undefined ? { mine: o.deviceId === viewerDeviceId } : {}),
    note: o.note,
    subtotal: o.subtotal,
    etaMinutes: o.etaMinutes,
    placedAt: o.placedAt.toISOString(),
    acceptedAt: iso(o.acceptedAt),
    readyAt: iso(o.readyAt),
    servedAt: iso(o.servedAt),
    cancelledAt: iso(o.cancelledAt),
    closedReason: o.closedReason,
    items: items.map(toOrderItem),
  };
}

type RequestRow = typeof schema.serviceRequests.$inferSelect;

export const toRequest = (r: RequestRow, tableLabel: string): ServiceRequestDto => ({
  id: r.id,
  type: r.type,
  status: r.status,
  note: r.note,
  sessionId: r.sessionId,
  tableId: r.tableId,
  tableLabel,
  createdAt: r.createdAt.toISOString(),
  acknowledgedAt: iso(r.acknowledgedAt),
  resolvedAt: iso(r.resolvedAt),
});

type PaymentRow = typeof schema.payments.$inferSelect;

export const toPayment = (p: PaymentRow): PaymentDto => ({
  id: p.id,
  method: p.method,
  status: p.status,
  amount: p.amount,
  tip: p.tip,
  provider: p.provider,
  createdAt: p.createdAt.toISOString(),
  confirmedAt: iso(p.confirmedAt),
});

type ReviewRow = typeof schema.reviews.$inferSelect;

export const toReview = (r: ReviewRow, tableLabel?: string | null): ReviewDto => ({
  id: r.id,
  rating: r.rating,
  compliments: r.compliments,
  comment: r.comment,
  guestName: r.guestName,
  isPublic: r.isPublic,
  createdAt: r.createdAt.toISOString(),
  ...(tableLabel !== undefined ? { tableLabel } : {}),
});

export const toStaffUser = (u: UserRow): StaffUserDto => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role,
  isActive: u.isActive,
  lastLoginAt: iso(u.lastLoginAt),
  createdAt: u.createdAt.toISOString(),
});
