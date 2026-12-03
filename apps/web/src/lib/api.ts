import type { ApiErrorBody } from '@tableflow/shared';

/** A failed API call. `code` is the server's machine-readable error code (contracts/api.md). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const isApiError = (err: unknown, code?: string): err is ApiError =>
  err instanceof ApiError && (code === undefined || err.code === code);

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Guest bearer token. Staff calls authenticate with the session cookie instead. */
  token?: string | null;
  signal?: AbortSignal;
}

export async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  return (await requestWithStatus<T>(path, opts)).data;
}

/** Like `request`, but also returns the HTTP status (e.g. 201 created vs 200 idempotent replay). */
export async function requestWithStatus<T>(
  path: string,
  opts: RequestOptions = {},
): Promise<{ data: T; status: number }> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;

  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: opts.method ?? (opts.body === undefined ? 'GET' : 'POST'),
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      credentials: 'same-origin',
      signal: opts.signal,
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new ApiError(0, 'NETWORK', 'You seem to be offline. Check your connection and try again.');
  }

  if (res.status === 204) return { data: undefined as T, status: 204 };
  const isJson = res.headers.get('content-type')?.includes('application/json');
  const payload: unknown = isJson ? await res.json().catch(() => null) : await res.text();

  if (!res.ok) {
    const body = (isJson ? payload : null) as ApiErrorBody | null;
    throw new ApiError(
      res.status,
      body?.error?.code ?? `HTTP_${res.status}`,
      body?.error?.message ??
        (res.status >= 500 ? 'Something went wrong on our side. Please try again.' : 'Request failed.'),
      body?.error?.details,
    );
  }
  return { data: payload as T, status: res.status };
}

/** Field-level messages from a VALIDATION_ERROR, keyed by the first path segment. */
export function fieldErrors(err: unknown): Record<string, string> {
  if (!isApiError(err, 'VALIDATION_ERROR') || !Array.isArray(err.details)) return {};
  const out: Record<string, string> = {};
  for (const issue of err.details as { path?: string; message?: string }[]) {
    const key = issue.path?.split('.')[0] ?? '';
    if (key && issue.message && !out[key]) out[key] = issue.message;
  }
  return out;
}

export const errorMessage = (err: unknown): string =>
  err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Something went wrong.';
