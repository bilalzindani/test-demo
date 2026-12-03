import { sql } from 'drizzle-orm';
import type { FastifyBaseLogger, FastifyReply, FastifyRequest } from 'fastify';
import pg from 'pg';
import type { RealtimeEvent } from '@tableflow/shared';
import type { DbOrTx } from '../db/client';

export const EVENTS_CHANNEL = 'tf_events';

/**
 * Queues a realtime event. Called inside a transaction, Postgres only delivers it if the
 * transaction commits, so screens never hear about writes that rolled back.
 */
export async function notify(db: DbOrTx, event: RealtimeEvent): Promise<void> {
  await db.execute(sql`select pg_notify(${EVENTS_CHANNEL}, ${JSON.stringify(event)})`);
}

export type Audience =
  { kind: 'staff'; restaurantId: string } | { kind: 'guest'; restaurantId: string; sessionId: string };

interface Subscriber {
  audience: Audience;
  send: (event: RealtimeEvent) => void;
}

/** Guests only hear about their own table; staff hear everything in their restaurant. */
export function audienceWants(audience: Audience, event: RealtimeEvent): boolean {
  if (audience.restaurantId !== event.restaurantId) return false;
  if (audience.kind === 'staff') return true;
  if (event.type === 'menu.updated') return true;
  return event.sessionId === audience.sessionId;
}

/** In-memory fan-out to the SSE connections held by this process. */
export class EventHub {
  private subscribers = new Set<Subscriber>();

  subscribe(audience: Audience, send: Subscriber['send']): () => void {
    const sub = { audience, send };
    this.subscribers.add(sub);
    return () => this.subscribers.delete(sub);
  }

  publish(event: RealtimeEvent): void {
    for (const sub of this.subscribers) {
      if (audienceWants(sub.audience, event)) {
        try {
          sub.send(event);
        } catch {
          /* a broken socket is cleaned up by its close handler */
        }
      }
    }
  }

  get size(): number {
    return this.subscribers.size;
  }
}

/**
 * Holds one dedicated LISTEN connection and republishes notifications into the hub.
 * Reconnects with capped exponential backoff, so a DB failover does not kill realtime.
 */
export function startListener(
  connectionString: string,
  hub: EventHub,
  log: FastifyBaseLogger,
): () => Promise<void> {
  let client: pg.Client | null = null;
  let stopped = false;
  let attempt = 0;
  let timer: NodeJS.Timeout | null = null;

  const schedule = () => {
    if (stopped) return;
    const delay = Math.min(30_000, 500 * 2 ** attempt++);
    timer = setTimeout(connect, delay);
  };

  const connect = async () => {
    if (stopped) return;
    const c = new pg.Client({ connectionString });
    client = c;
    c.on('notification', (msg) => {
      if (msg.channel !== EVENTS_CHANNEL || !msg.payload) return;
      try {
        hub.publish(JSON.parse(msg.payload) as RealtimeEvent);
      } catch (err) {
        log.warn({ err }, 'Dropping malformed realtime event');
      }
    });
    c.on('error', (err) => {
      log.error({ err }, 'Realtime listener connection error');
    });
    c.on('end', () => {
      if (!stopped) {
        log.warn('Realtime listener disconnected, reconnecting');
        schedule();
      }
    });
    try {
      await c.connect();
      await c.query(`LISTEN ${EVENTS_CHANNEL}`);
      attempt = 0;
      log.info('Realtime listener connected');
    } catch (err) {
      log.error({ err }, 'Realtime listener failed to connect');
      c.end().catch(() => undefined);
    }
  };

  void connect();

  return async () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    await client?.end().catch(() => undefined);
  };
}

const HEARTBEAT_MS = 25_000;

/** Turns the request into a Server-Sent Events stream for the given audience. */
export function openEventStream(
  request: FastifyRequest,
  reply: FastifyReply,
  hub: EventHub,
  audience: Audience,
): void {
  reply.hijack();
  const res = reply.raw;
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  });
  res.write('retry: 3000\n\n');
  res.write(`event: ready\ndata: {}\n\n`);

  const unsubscribe = hub.subscribe(audience, (event) => {
    res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
  });
  const heartbeat = setInterval(() => res.write(': ping\n\n'), HEARTBEAT_MS);

  const cleanup = () => {
    clearInterval(heartbeat);
    unsubscribe();
  };
  request.raw.on('close', cleanup);
  res.on('error', cleanup);
}
