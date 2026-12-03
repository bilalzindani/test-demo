import { describe, expect, it } from 'vitest';
import { loadConfig, servesHttps } from '../src/config';

const base = {
  DATABASE_URL: 'postgres://u:p@db:5432/app',
  GUEST_TOKEN_SECRET: 'x'.repeat(40),
};

describe('configuration', () => {
  it('requires https for a public production origin', () => {
    expect(() =>
      loadConfig({ ...base, NODE_ENV: 'production', APP_ORIGIN: 'http://dine.example.com' }),
    ).toThrow(/must be https/);
    expect(
      loadConfig({ ...base, NODE_ENV: 'production', APP_ORIGIN: 'https://dine.example.com' }).APP_ORIGIN,
    ).toBe('https://dine.example.com');
  });

  it('lets a production build run on localhost for a local trial', () => {
    const config = loadConfig({ ...base, NODE_ENV: 'production', APP_ORIGIN: 'http://localhost:3000' });
    expect(servesHttps(config)).toBe(false); // so cookies are not marked Secure on plain http
  });

  it('rejects short guest token secrets and Stripe keys without a webhook secret', () => {
    expect(() =>
      loadConfig({ ...base, APP_ORIGIN: 'http://localhost:5173', GUEST_TOKEN_SECRET: 'short' }),
    ).toThrow(/GUEST_TOKEN_SECRET/);
    expect(() =>
      loadConfig({
        ...base,
        NODE_ENV: 'production',
        APP_ORIGIN: 'https://dine.example.com',
        STRIPE_SECRET_KEY: 'sk_live_x',
      }),
    ).toThrow(/STRIPE_WEBHOOK_SECRET/);
  });
});
