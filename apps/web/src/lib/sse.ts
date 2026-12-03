import { useEffect, useRef, useState } from 'react';
import type { RealtimeEvent } from '@tableflow/shared';

export type StreamStatus = 'connecting' | 'open' | 'offline';

interface Options {
  /** API path, e.g. `/staff/stream`. Pass null to stay disconnected. */
  path: string | null;
  token?: string | null;
  onEvent: (event: RealtimeEvent) => void;
  /** Called on every (re)connect: anything may have changed while we were away, so refetch. */
  onOpen?: () => void;
  /** 401/403/409 from the stream: stop retrying and let the caller decide. */
  onAuthError?: (status: number) => void;
}

/**
 * Server-sent events over fetch (EventSource cannot send an Authorization header).
 * Reconnects with capped exponential backoff and resets it when the tab becomes visible or the device comes online.
 */
export function useEventStream({ path, token, onEvent, onOpen, onAuthError }: Options): StreamStatus {
  const [status, setStatus] = useState<StreamStatus>('connecting');
  const handlers = useRef({ onEvent, onOpen, onAuthError });
  useEffect(() => {
    handlers.current = { onEvent, onOpen, onAuthError };
  });

  useEffect(() => {
    if (!path) return;
    let stopped = false;
    let attempt = 0;
    let controller: AbortController | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let wake: (() => void) | null = null;

    const sleep = (ms: number) =>
      new Promise<void>((resolve) => {
        wake = resolve;
        timer = setTimeout(resolve, ms);
      });

    const connect = async () => {
      while (!stopped) {
        controller = new AbortController();
        try {
          const res = await fetch(`/api${path}`, {
            headers: { accept: 'text/event-stream', ...(token ? { authorization: `Bearer ${token}` } : {}) },
            credentials: 'same-origin',
            cache: 'no-store',
            signal: controller.signal,
          });
          if ([401, 403, 409].includes(res.status)) {
            setStatus('offline');
            handlers.current.onAuthError?.(res.status);
            return;
          }
          if (!res.ok || !res.body) throw new Error(`stream ${res.status}`);
          await read(res.body, () => {
            attempt = 0;
            setStatus('open');
            handlers.current.onOpen?.();
          });
        } catch (err) {
          if (stopped || (err as Error).name === 'AbortError') return;
        }
        if (stopped) return;
        setStatus(navigator.onLine ? 'connecting' : 'offline');
        const delay = Math.min(15_000, 1_000 * 2 ** attempt) * (0.75 + Math.random() * 0.5);
        attempt += 1;
        await sleep(delay);
      }
    };

    const read = async (body: ReadableStream<Uint8Array>, opened: () => void) => {
      const reader = body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return;
        buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
        let idx: number;
        while ((idx = buffer.indexOf('\n\n')) !== -1) {
          const block = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          let type = 'message';
          let data = '';
          for (const line of block.split('\n')) {
            if (line.startsWith('event:')) type = line.slice(6).trim();
            else if (line.startsWith('data:')) data += line.slice(5).trim();
          }
          if (type === 'ready') opened();
          else if (data) {
            try {
              handlers.current.onEvent(JSON.parse(data) as RealtimeEvent);
            } catch {
              /* ignore malformed frames */
            }
          }
        }
      }
    };

    const retryNow = () => {
      attempt = 0;
      clearTimeout(timer);
      wake?.();
    };
    const onVisible = () => document.visibilityState === 'visible' && retryNow();
    window.addEventListener('online', retryNow);
    document.addEventListener('visibilitychange', onVisible);
    setStatus('connecting');
    void connect();

    return () => {
      stopped = true;
      controller?.abort();
      clearTimeout(timer);
      wake?.();
      window.removeEventListener('online', retryNow);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [path, token]);

  return status;
}

/** Coalesces bursts of events (a payment touches session, bill and floor at once) into one callback. */
export function debounce<A extends unknown[]>(fn: (...args: A) => void, ms: number) {
  let t: ReturnType<typeof setTimeout> | undefined;
  return (...args: A) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}
