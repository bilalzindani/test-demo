/**
 * Response shapes of the API (contracts/api.md). Dates travel as ISO strings.
 */
import type {
  PaymentMethod,
  PaymentStatus,
  RequestStatus,
  RequestType,
  SessionStatus,
  Station,
} from './constants';
import type { OrderStatus } from './orders';
import type { Bill } from './pricing';
import type { Role } from './roles';

export interface PublicRestaurantDto {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  currency: string;
  timezone: string;
  taxBps: number;
  serviceBps: number;
  wifiSsid: string | null;
  wifiPassword: string | null;
  googleReviewUrl: string | null;
  orderingEnabled: boolean;
  onlinePaymentsEnabled: boolean;
  brandColor: string | null;
  logoUrl: string | null;
}

export interface RestaurantSettingsDto extends PublicRestaurantDto {
  googlePlaceId: string | null;
  whatsappTo: string | null;
  reportTime: string;
}

export interface TableDto {
  id: string;
  label: string;
  area: string | null;
  seats: number;
}

export interface AdminTableDto extends TableDto {
  qrToken: string;
  isActive: boolean;
  sortOrder: number;
}

export interface MenuOptionDto {
  id: string;
  name: string;
  priceDelta: number;
  isAvailable: boolean;
}

export interface MenuGroupDto {
  id: string;
  name: string;
  minSelect: number;
  maxSelect: number;
  options: MenuOptionDto[];
}

export interface MenuItemDto {
  id: string;
  categoryId: string;
  name: string;
  description: string | null;
  price: number;
  imageUrl: string | null;
  isVeg: boolean;
  spiceLevel: number;
  allergens: string[];
  tags: string[];
  prepMinutes: number;
  isAvailable: boolean;
  modifierGroups: MenuGroupDto[];
}

export interface AdminMenuItemDto extends MenuItemDto {
  isActive: boolean;
  sortOrder: number;
}

export interface MenuCategoryDto {
  id: string;
  name: string;
  description: string | null;
  station: Station;
  availableFrom: string | null;
  availableTo: string | null;
  items: MenuItemDto[];
}

export interface AdminMenuCategoryDto extends Omit<MenuCategoryDto, 'items'> {
  isActive: boolean;
  sortOrder: number;
  items: AdminMenuItemDto[];
}

export interface OrderItemDto {
  id: string;
  menuItemId: string | null;
  name: string;
  station: Station;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  modifiers: { group: string; option: string; priceDelta: number }[];
  note: string | null;
  prepared: boolean;
}

export interface OrderDto {
  id: string;
  number: number;
  status: OrderStatus;
  sessionId: string;
  tableId: string;
  tableLabel: string;
  guestName: string | null;
  mine?: boolean;
  note: string | null;
  subtotal: number;
  etaMinutes: number | null;
  placedAt: string;
  acceptedAt: string | null;
  readyAt: string | null;
  servedAt: string | null;
  cancelledAt: string | null;
  closedReason: string | null;
  items: OrderItemDto[];
}

export interface ServiceRequestDto {
  id: string;
  type: RequestType;
  status: RequestStatus;
  note: string | null;
  sessionId: string;
  tableId: string;
  tableLabel: string;
  createdAt: string;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
}

export interface PaymentDto {
  id: string;
  method: PaymentMethod;
  status: PaymentStatus;
  amount: number;
  tip: number;
  provider: string;
  createdAt: string;
  confirmedAt: string | null;
}

export interface ReviewDto {
  id: string;
  rating: number;
  compliments: string[];
  comment: string | null;
  guestName: string | null;
  isPublic: boolean;
  createdAt: string;
  tableLabel?: string | null;
}

export interface SessionDto {
  id: string;
  status: SessionStatus;
  tableId: string;
  openedAt: string;
  closedAt: string | null;
}

export interface JoinResponse {
  token: string;
  restaurant: PublicRestaurantDto;
  table: TableDto;
  session: SessionDto;
}

export interface GuestSessionView {
  session: SessionDto;
  table: TableDto;
  restaurant: PublicRestaurantDto;
  orders: OrderDto[];
  bill: Bill;
  requests: ServiceRequestDto[];
  payments: PaymentDto[];
  myReview: ReviewDto | null;
  etaSuggestion: number;
}

export interface GuestMenuDto {
  categories: MenuCategoryDto[];
}

export interface StaffUserDto {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface MeResponse {
  user: StaffUserDto;
  restaurant: RestaurantSettingsDto;
}

export interface FloorTableDto extends TableDto {
  isActive: boolean;
  session: null | {
    id: string;
    status: SessionStatus;
    openedAt: string;
    bill: Bill;
    openRequests: number;
    activeOrders: number;
    readyOrders: number;
  };
}

export interface SessionDetailDto {
  session: SessionDto;
  table: TableDto;
  orders: OrderDto[];
  payments: PaymentDto[];
  requests: ServiceRequestDto[];
  bill: Bill;
}

export interface AnalyticsDto {
  range: { from: string; to: string; timezone: string };
  kpis: {
    revenue: number;
    orders: number;
    avgOrderValue: number;
    tips: number;
    itemsSold: number;
    sessions: number;
    avgRating: number | null;
    reviews: number;
    avgPrepMinutes: number | null;
    avgResponseMinutes: number | null;
    openTables: number;
    cancelledOrders: number;
  };
  byHour: { hour: number; revenue: number; orders: number }[];
  byDay: { date: string; revenue: number; orders: number }[];
  topItems: { name: string; quantity: number; revenue: number }[];
  paymentMix: { method: PaymentMethod; amount: number; count: number }[];
  ratings: { rating: number; count: number }[];
}

export interface AuditLogDto {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  data: Record<string, unknown>;
  createdAt: string;
  user: { id: string; name: string } | null;
}

export interface OutboxMessageDto {
  id: string;
  channel: string;
  recipient: string;
  status: string;
  attempts: number;
  lastError: string | null;
  createdAt: string;
  sentAt: string | null;
  preview: string;
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}
