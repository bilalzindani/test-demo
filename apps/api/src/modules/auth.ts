import { eq, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { loginSchema, type MeResponse } from '@tableflow/shared';
import { schema } from '../db/client';
import { STAFF_COOKIE, clearStaffCookie, createStaffSession, requireStaff, staffOf } from '../lib/auth';
import { getDummyHash, sha256, verifyPassword } from '../lib/crypto';
import { AppError } from '../lib/errors';
import { parse } from '../lib/validate';
import { toSettings, toStaffUser } from '../services/serializers';

export async function authRoutes(app: FastifyInstance) {
  const { ctx } = app;

  app.post(
    '/auth/login',
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: '15 minutes',
          // Counted per IP *and* account: one address cannot hammer an account, yet a restaurant's devices,
          // which usually share one public IP, can all sign in at the start of a shift. Runs after the body
          // is parsed, since the key needs the email.
          hook: 'preHandler',
          keyGenerator: (req) => {
            const email = (req.body as { email?: unknown } | undefined)?.email;
            return `${req.ip}|${typeof email === 'string' ? email.toLowerCase() : ''}`;
          },
        },
      },
    },
    async (req, reply): Promise<MeResponse> => {
      const body = parse(loginSchema, req.body);
      const [row] = await ctx.db
        .select({ user: schema.users, restaurant: schema.restaurants })
        .from(schema.users)
        .innerJoin(schema.restaurants, eq(schema.restaurants.id, schema.users.restaurantId))
        .where(eq(sql`lower(${schema.users.email})`, body.email.toLowerCase()))
        .limit(1);

      // Always run one scrypt so unknown emails cost the same time as wrong passwords.
      const ok = await verifyPassword(body.password, row?.user.passwordHash ?? (await getDummyHash()));
      if (!row || !ok || !row.user.isActive) {
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
      }

      await ctx.db
        .update(schema.users)
        .set({ lastLoginAt: new Date() })
        .where(eq(schema.users.id, row.user.id));
      await createStaffSession(ctx, row.user.id, req, reply);
      return { user: toStaffUser(row.user), restaurant: toSettings(row.restaurant, ctx) };
    },
  );

  app.post('/auth/logout', async (req, reply) => {
    const token = req.cookies[STAFF_COOKIE];
    if (token)
      await ctx.db.delete(schema.authSessions).where(eq(schema.authSessions.tokenHash, sha256(token)));
    clearStaffCookie(reply, ctx);
    reply.code(204);
  });

  app.get('/auth/me', { preHandler: requireStaff() }, async (req): Promise<MeResponse> => {
    const { user, restaurant } = staffOf(req);
    return { user: toStaffUser(user), restaurant: toSettings(restaurant, ctx) };
  });
}
