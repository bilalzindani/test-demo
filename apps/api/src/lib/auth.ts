import { and, eq, gt } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest, preHandlerAsyncHookHandler } from 'fastify';
import { can, type Permission } from '@tableflow/shared';
import { servesHttps } from '../config';
import type { AppContext, GuestPrincipal, StaffPrincipal } from '../context';
import { schema } from '../db/client';
import { randomToken, sha256, verifyGuestToken } from './crypto';
import { AppError, forbidden, unauthorized } from './errors';

export const STAFF_COOKIE = 'tf_session';
export const STAFF_SESSION_TTL_MS = 12 * 60 * 60 * 1000;
export const GUEST_TOKEN_MAX_AGE_S = 12 * 60 * 60;

export async function createStaffSession(
  ctx: AppContext,
  userId: string,
  req: FastifyRequest,
  reply: FastifyReply,
) {
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + STAFF_SESSION_TTL_MS);
  await ctx.db.insert(schema.authSessions).values({
    userId,
    tokenHash: sha256(token),
    expiresAt,
    ip: req.ip,
    userAgent: req.headers['user-agent']?.slice(0, 300) ?? null,
  });
  reply.setCookie(STAFF_COOKIE, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: servesHttps(ctx.config),
    expires: expiresAt,
    signed: false,
  });
}

export function clearStaffCookie(reply: FastifyReply, ctx: AppContext) {
  reply.clearCookie(STAFF_COOKIE, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: servesHttps(ctx.config),
  });
}

async function loadStaff(ctx: AppContext, req: FastifyRequest): Promise<StaffPrincipal | null> {
  const token = req.cookies[STAFF_COOKIE];
  if (!token) return null;
  const now = new Date();
  const [row] = await ctx.db
    .select({ session: schema.authSessions, user: schema.users, restaurant: schema.restaurants })
    .from(schema.authSessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.authSessions.userId))
    .innerJoin(schema.restaurants, eq(schema.restaurants.id, schema.users.restaurantId))
    .where(and(eq(schema.authSessions.tokenHash, sha256(token)), gt(schema.authSessions.expiresAt, now)))
    .limit(1);
  if (!row || !row.user.isActive) return null;

  // Sliding expiry: refresh once less than half the lifetime is left.
  if (row.session.expiresAt.getTime() - now.getTime() < STAFF_SESSION_TTL_MS / 2) {
    await ctx.db
      .update(schema.authSessions)
      .set({ expiresAt: new Date(now.getTime() + STAFF_SESSION_TTL_MS) })
      .where(eq(schema.authSessions.id, row.session.id));
  }
  return { user: row.user, restaurant: row.restaurant, authSessionId: row.session.id };
}

/** preHandler: requires a signed-in, active staff member, optionally holding a permission. */
export function requireStaff(permission?: Permission): preHandlerAsyncHookHandler {
  return async function (req) {
    const staff = await loadStaff(this.ctx, req);
    if (!staff) throw unauthorized();
    if (permission && !can(staff.user.role, permission)) throw forbidden();
    req.staff = staff;
  };
}

/** preHandler: requires a valid guest token whose dining session is still open. */
export const requireGuest: preHandlerAsyncHookHandler = async function (req) {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
  if (!token) throw unauthorized('Scan the QR code on your table to continue.');
  const claims = verifyGuestToken(token, this.ctx.config.GUEST_TOKEN_SECRET, GUEST_TOKEN_MAX_AGE_S);
  if (!claims)
    throw new AppError(
      401,
      'GUEST_TOKEN_INVALID',
      'Your table session expired. Please scan the QR code again.',
    );

  const [row] = await this.ctx.db
    .select({ session: schema.diningSessions, restaurant: schema.restaurants })
    .from(schema.diningSessions)
    .innerJoin(schema.restaurants, eq(schema.restaurants.id, schema.diningSessions.restaurantId))
    .where(and(eq(schema.diningSessions.id, claims.s), eq(schema.diningSessions.restaurantId, claims.r)))
    .limit(1);
  if (!row)
    throw new AppError(
      401,
      'GUEST_TOKEN_INVALID',
      'Your table session expired. Please scan the QR code again.',
    );
  if (row.session.status === 'CLOSED') {
    throw new AppError(
      409,
      'SESSION_CLOSED',
      'This table has been cleared. Scan again to start a new order.',
    );
  }
  req.guest = { session: row.session, restaurant: row.restaurant, deviceId: claims.d };
};

export function staffOf(req: FastifyRequest): StaffPrincipal {
  if (!req.staff) throw unauthorized();
  return req.staff;
}

export function guestOf(req: FastifyRequest): GuestPrincipal {
  if (!req.guest) throw unauthorized();
  return req.guest;
}
