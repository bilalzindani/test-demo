import {
  createHash,
  createHmac,
  randomBytes,
  scrypt as scryptCb,
  timingSafeEqual,
  type ScryptOptions,
} from 'node:crypto';

const scrypt = (password: string, salt: Buffer, keylen: number, opts: ScryptOptions) =>
  new Promise<Buffer>((resolve, reject) =>
    scryptCb(password, salt, keylen, opts, (err, key) => (err ? reject(err) : resolve(key))),
  );

const SCRYPT = { N: 2 ** 15, r: 8, p: 1, keylen: 64, maxmem: 64 * 1024 * 1024 };

/** Format: scrypt$N$r$p$salt$hash (base64url). Parameters are stored so they can be raised later. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password.normalize('NFKC'), salt, SCRYPT.keylen, SCRYPT);
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64url'), key.toString('base64url')].join(
    '$',
  );
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, n, r, p, saltB64, hashB64] = stored.split('$');
  if (algo !== 'scrypt' || !n || !r || !p || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64url');
  const key = await scrypt(password.normalize('NFKC'), Buffer.from(saltB64, 'base64url'), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: SCRYPT.maxmem,
  });
  return key.length === expected.length && timingSafeEqual(key, expected);
}

/**
 * A real hash of a random password. Login verifies against it when the email is unknown,
 * so response time does not reveal which emails exist.
 */
let dummyHash: Promise<string> | null = null;
export function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword(randomBytes(16).toString('hex'));
  return dummyHash;
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

/** Unbiased base62 string; 22 chars ≈ 131 bits of entropy (used for table QR tokens). */
export function base62Token(length = 22): string {
  let out = '';
  while (out.length < length) {
    for (const byte of randomBytes(length * 2)) {
      if (byte < 248) out += BASE62[byte % 62]; // 248 = 62 × 4: reject the tail to avoid modulo bias
      if (out.length === length) break;
    }
  }
  return out;
}

// ── Guest tokens ───────────────────────────────────────────────────────────────

export interface GuestClaims {
  /** dining session id */
  s: string;
  /** restaurant id */
  r: string;
  /** device id */
  d: string;
  /** issued at, unix seconds */
  iat: number;
}

const sign = (data: string, secret: string) => createHmac('sha256', secret).update(data).digest('base64url');

export function signGuestToken(claims: Omit<GuestClaims, 'iat'>, secret: string, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ ...claims, iat: Math.floor(now / 1000) })).toString(
    'base64url',
  );
  return `${payload}.${sign(payload, secret)}`;
}

export function verifyGuestToken(
  token: string,
  secret: string,
  maxAgeSeconds: number,
  now = Date.now(),
): GuestClaims | null {
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;
  const expected = Buffer.from(sign(payload, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as GuestClaims;
    if (typeof claims.s !== 'string' || typeof claims.r !== 'string' || typeof claims.d !== 'string')
      return null;
    if (typeof claims.iat !== 'number' || now / 1000 - claims.iat > maxAgeSeconds) return null;
    return claims;
  } catch {
    return null;
  }
}
