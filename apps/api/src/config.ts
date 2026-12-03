import { z } from 'zod';

const bool = z
  .enum(['true', 'false', '1', '0', ''])
  .optional()
  .transform((v) => v === 'true' || v === '1');

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().default('0.0.0.0'),
    PORT: z.coerce.number().int().default(3000),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    DATABASE_URL: z.string().min(1),
    DATABASE_POOL_MAX: z.coerce.number().int().min(2).max(100).default(10),
    /** Public origin of the app, e.g. https://dine.example.com. Used for CSRF origin checks and redirect URLs. */
    APP_ORIGIN: z.url(),
    GUEST_TOKEN_SECRET: z.string().min(32, 'GUEST_TOKEN_SECRET must be at least 32 characters'),
    TRUST_PROXY: bool,
    MIGRATE_ON_BOOT: bool,
    SEED_DEMO: bool,
    /** Shows "try a demo table" links on the landing page. Never enable for a real restaurant. */
    DEMO_MODE: bool,
    /** Serve the built SPA from this directory (production single-container mode). */
    STATIC_DIR: z.string().optional(),
    STRIPE_SECRET_KEY: z.string().optional(),
    STRIPE_WEBHOOK_SECRET: z.string().optional(),
    WHATSAPP_TOKEN: z.string().optional(),
    WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
    WHATSAPP_API_VERSION: z.string().default('v21.0'),
    /** Approved template for business-initiated messages; when unset, free-form text is sent. */
    WHATSAPP_TEMPLATE_NAME: z.string().optional(),
    WHATSAPP_TEMPLATE_LANG: z.string().default('en'),
    WORKERS_ENABLED: z
      .enum(['true', 'false'])
      .default('true')
      .transform((v) => v === 'true'),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production') {
      // Plain http is only acceptable for a local trial (docker compose on this machine).
      if (!env.APP_ORIGIN.startsWith('https://') && !isLocalOrigin(env.APP_ORIGIN)) {
        ctx.addIssue({ code: 'custom', path: ['APP_ORIGIN'], message: 'must be https in production' });
      }
      if (env.STRIPE_SECRET_KEY && !env.STRIPE_WEBHOOK_SECRET) {
        ctx.addIssue({
          code: 'custom',
          path: ['STRIPE_WEBHOOK_SECRET'],
          message: 'required when STRIPE_SECRET_KEY is set',
        });
      }
    }
  });

export type Config = z.infer<typeof EnvSchema>;

function isLocalOrigin(origin: string): boolean {
  try {
    return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname);
  } catch {
    return false;
  }
}

/**
 * Whether the app is served over https. Secure cookies, HSTS and upgrade-insecure-requests follow
 * the real origin rather than NODE_ENV, so a production build also runs on http://localhost.
 */
export const servesHttps = (config: Pick<Config, 'APP_ORIGIN'>) => config.APP_ORIGIN.startsWith('https://');

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${lines}`);
  }
  return parsed.data;
}
