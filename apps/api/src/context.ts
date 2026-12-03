import type pg from 'pg';
import type { Config } from './config';
import type { Database } from './db/client';
import type { schema } from './db/client';
import type { EventHub } from './lib/events';
import type { Notifier } from './services/notifications';
import type { PaymentProvider } from './services/payment-provider';

export interface AppContext {
  config: Config;
  db: Database;
  pool: pg.Pool;
  hub: EventHub;
  /** Null when no online payment provider is configured: guests then only see cash and counter. */
  payments: PaymentProvider | null;
  notifier: Notifier;
}

export type UserRow = typeof schema.users.$inferSelect;
export type RestaurantRow = typeof schema.restaurants.$inferSelect;
export type SessionRow = typeof schema.diningSessions.$inferSelect;

export interface StaffPrincipal {
  user: UserRow;
  restaurant: RestaurantRow;
  authSessionId: string;
}

export interface GuestPrincipal {
  session: SessionRow;
  restaurant: RestaurantRow;
  deviceId: string;
}

declare module 'fastify' {
  interface FastifyInstance {
    ctx: AppContext;
  }
  interface FastifyRequest {
    staff?: StaffPrincipal;
    guest?: GuestPrincipal;
  }
}
