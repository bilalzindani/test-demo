export const SESSION_STATUSES = ['OPEN', 'BILL_REQUESTED', 'PAID', 'CLOSED'] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

export const REQUEST_TYPES = ['CALL_WAITER', 'WATER', 'REQUEST_BILL'] as const;
export type RequestType = (typeof REQUEST_TYPES)[number];

export const REQUEST_TYPE_LABELS: Record<RequestType, string> = {
  CALL_WAITER: 'Waiter called',
  WATER: 'Water requested',
  REQUEST_BILL: 'Bill requested',
};

export const REQUEST_STATUSES = ['OPEN', 'ACKNOWLEDGED', 'RESOLVED'] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const PAYMENT_METHODS = ['ONLINE', 'CASH', 'CARD_AT_COUNTER'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  ONLINE: 'Online',
  CASH: 'Cash',
  CARD_AT_COUNTER: 'Card at counter',
};

export const PAYMENT_STATUSES = ['PENDING', 'SUCCEEDED', 'FAILED', 'CANCELLED'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const STATIONS = ['KITCHEN', 'BAR'] as const;
export type Station = (typeof STATIONS)[number];

export const COMPLIMENTS = [
  'Delicious food',
  'Friendly staff',
  'Quick service',
  'Great ambience',
  'Value for money',
  'Clean & hygienic',
] as const;

export const ITEM_TAGS = ['bestseller', 'chef-special', 'new', 'signature'] as const;

export const ALLERGENS = ['gluten', 'dairy', 'nuts', 'egg', 'soy', 'sesame', 'shellfish', 'fish'] as const;

/** Ratings at or below this alert the manager (service recovery, spec US-8.4). */
export const LOW_RATING_THRESHOLD = 3;

export const SSE_EVENT_TYPES = [
  'order.created',
  'order.updated',
  'request.created',
  'request.updated',
  'session.updated',
  'payment.updated',
  'menu.updated',
  'review.created',
  'table.updated',
] as const;
export type SseEventType = (typeof SSE_EVENT_TYPES)[number];

export interface RealtimeEvent {
  type: SseEventType;
  restaurantId: string;
  sessionId?: string;
  entityId?: string;
}

export function googleReviewUrl(placeId: string): string {
  return `https://search.google.com/local/writereview?placeid=${encodeURIComponent(placeId)}`;
}

/** Content of a QR code that joins a WiFi network on iOS and Android cameras. */
export function wifiQrPayload(ssid: string, password: string | null): string {
  const esc = (s: string) => s.replace(/([\\;,:"])/g, '\\$1');
  return password ? `WIFI:T:WPA;S:${esc(ssid)};P:${esc(password)};;` : `WIFI:T:nopass;S:${esc(ssid)};;`;
}
