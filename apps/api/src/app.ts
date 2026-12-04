import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import Fastify, {
  type FastifyError,
  type FastifyInstance,
  type FastifyRequest,
  type FastifyServerOptions,
} from 'fastify';
import { sql } from 'drizzle-orm';
import { ZodError } from 'zod';
import { servesHttps } from './config';
import type { AppContext } from './context';
import { GUEST_TOKEN_MAX_AGE_S } from './lib/auth';
import { verifyGuestToken } from './lib/crypto';
import { AppError, forbidden } from './lib/errors';
import { adminRoutes } from './modules/admin';
import { authRoutes } from './modules/auth';
import { guestRoutes, publicRoutes } from './modules/guest';
import { staffRoutes } from './modules/staff';
import { webhookRoutes } from './modules/webhooks';

/**
 * Rate limits follow the caller rather than only the network address. A restaurant's guests and staff
 * usually share one public IP (the venue's Wi-Fi), so per-IP buckets would let one busy dining room lock
 * itself out. A guest with a valid table token gets a bucket per device; the token is checked by its HMAC
 * alone (no database), and anything unsigned or forged falls back to the IP, so inventing tokens buys nothing.
 */
export function rateLimitKey(req: FastifyRequest, guestTokenSecret: string): string {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    const claims = verifyGuestToken(header.slice(7), guestTokenSecret, GUEST_TOKEN_MAX_AGE_S);
    if (claims) return `guest:${claims.s}:${claims.d}`;
  }
  return `ip:${req.ip}`;
}

export interface BuildOptions {
  logger?: FastifyServerOptions['logger'];
  rateLimit?: boolean;
}

export function loggerOptions(ctx: AppContext): FastifyServerOptions['logger'] {
  const pretty = ctx.config.NODE_ENV === 'development';
  return {
    level: ctx.config.LOG_LEVEL,
    redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
    ...(pretty
      ? {
          transport: {
            target: 'pino-pretty',
            options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname' },
          },
        }
      : {}),
  };
}

export async function buildApp(ctx: AppContext, opts: BuildOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: opts.logger ?? loggerOptions(ctx),
    trustProxy: ctx.config.TRUST_PROXY,
    requestIdHeader: 'x-request-id',
    genReqId: () => randomUUID(),
    forceCloseConnections: true,
    bodyLimit: 256 * 1024,
  });
  app.decorate('ctx', ctx);

  await app.register(cookie);
  await app.register(helmet, {
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        'default-src': ["'self'"],
        'script-src': ["'self'"],
        'style-src': ["'self'", "'unsafe-inline'"],
        'img-src': ["'self'", 'data:', 'blob:', 'https:'],
        'font-src': ["'self'", 'data:'],
        'connect-src': ["'self'"],
        'frame-ancestors': ["'none'"],
        'base-uri': ["'self'"],
        'form-action': ["'self'"],
        'object-src': ["'none'"],
        ...(servesHttps(ctx.config) ? { 'upgrade-insecure-requests': [] } : {}),
      },
    },
    crossOriginEmbedderPolicy: false,
    hsts: servesHttps(ctx.config) ? { maxAge: 15552000, includeSubDomains: true } : false,
  });
  if (opts.rateLimit ?? true) {
    await app.register(rateLimit, {
      global: true,
      max: 600,
      timeWindow: '1 minute',
      keyGenerator: (req) => rateLimitKey(req, ctx.config.GUEST_TOKEN_SECRET),
      // The web app's files are static, cacheable and cheap: a dining room of phones opening the menu at
      // once must not use up the budget the kitchen display and floor tablets share.
      allowList: (req) => !req.url.startsWith('/api/'),
    });
  }

  // CSRF defence in depth for cookie-authenticated routes (SameSite=Lax is the first line).
  // A state-changing request must come from the configured origin or be same-origin with the host it
  // was sent to. The second case lets phones on the same network use the server by its local address
  // (http://192.168.x.x:3000) while any other site's page is still refused: a browser always sends the
  // real Origin, and cookies are never shared across hosts.
  const allowedOrigin = new URL(ctx.config.APP_ORIGIN).origin;
  app.addHook('onRequest', async (req) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return;
    if (req.url.startsWith('/api/webhooks/')) return;
    const origin = req.headers.origin;
    if (!origin || origin === allowedOrigin) return;
    if (origin === `${req.protocol}://${req.host}`) return;
    throw forbidden('Cross-site request blocked.');
  });

  app.addHook('onSend', async (req, reply) => {
    reply.header('x-request-id', req.id);
    if (req.url.startsWith('/api/')) reply.header('cache-control', 'no-store');
  });

  app.setErrorHandler((err: FastifyError | AppError | ZodError, req, reply) => {
    if (err instanceof ZodError) {
      return reply.code(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: err.issues[0]?.message ?? 'Invalid request.',
          details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        },
      });
    }
    if (err instanceof AppError) {
      if (err.statusCode >= 500) req.log.error({ err }, err.message);
      return reply.code(err.statusCode).send({
        error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) },
      });
    }
    const status = (err as FastifyError).statusCode ?? 500;
    if (status === 429) {
      return reply.code(429).send({
        error: { code: 'RATE_LIMITED', message: 'Too many requests. Please wait a moment and try again.' },
      });
    }
    if (status < 500) {
      return reply
        .code(status)
        .send({ error: { code: (err as FastifyError).code ?? 'BAD_REQUEST', message: err.message } });
    }
    req.log.error({ err }, 'Unhandled error');
    return reply.code(500).send({
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong on our side. Please try again.' },
    });
  });

  app.get('/api/health', { config: { rateLimit: false } }, async () => ({ status: 'ok' }));
  app.get('/api/ready', { config: { rateLimit: false } }, async (_req, reply) => {
    try {
      await ctx.db.execute(sql`select 1`);
      return { status: 'ready' };
    } catch {
      return reply.code(503).send({ status: 'unavailable' });
    }
  });

  for (const routes of [publicRoutes, guestRoutes, authRoutes, staffRoutes, adminRoutes, webhookRoutes]) {
    await app.register(routes, { prefix: '/api' });
  }

  const staticDir = ctx.config.STATIC_DIR ? path.resolve(ctx.config.STATIC_DIR) : null;
  if (staticDir && existsSync(path.join(staticDir, 'index.html'))) {
    await app.register(fastifyStatic, {
      root: staticDir,
      wildcard: false,
      setHeaders: (res, filePath) => {
        res.setHeader(
          'cache-control',
          filePath.includes(`${path.sep}assets${path.sep}`)
            ? 'public, max-age=31536000, immutable'
            : 'no-cache',
        );
      },
    });
  }

  app.setNotFoundHandler((req, reply) => {
    if (!req.url.startsWith('/api/') && staticDir && (req.method === 'GET' || req.method === 'HEAD')) {
      // Client-side routes (/t/:token, /kitchen, /admin/...) all serve the SPA shell.
      return reply.header('cache-control', 'no-cache').sendFile('index.html');
    }
    return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Route not found.' } });
  });

  return app;
}
