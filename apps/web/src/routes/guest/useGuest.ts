import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { GuestMenuDto, GuestSessionView, JoinResponse, RealtimeEvent } from '@tableflow/shared';
import { errorMessage, isApiError, request } from '../../lib/api';
import {
  clearGuestAuth,
  deviceId,
  loadGuestAuth,
  saveGuestAuth,
  type GuestAuth,
} from '../../lib/guest-store';
import { debounce, useEventStream } from '../../lib/sse';

export type Phase = 'joining' | 'ready' | 'closed' | 'invalid' | 'error';

/**
 * Owns a guest's connection to their table: joining from the QR token, keeping the token,
 * recovering from expiry, and noticing when staff clear the table.
 */
export function useGuest(qrToken: string) {
  const qc = useQueryClient();
  const [auth, setAuth] = useState<GuestAuth | null>(() => loadGuestAuth(qrToken));
  const [phase, setPhase] = useState<Phase>(auth ? 'ready' : 'joining');
  const [joinError, setJoinError] = useState<string | null>(null);
  const hadLiveSession = useRef(false);
  const joining = useRef(false);

  const join = useCallback(async () => {
    if (joining.current) return;
    joining.current = true;
    setPhase('joining');
    try {
      const res = await request<JoinResponse>('/public/join', { body: { qrToken, deviceId: deviceId() } });
      const next = { token: res.token, sessionId: res.session.id, savedAt: Date.now() };
      saveGuestAuth(qrToken, next);
      setAuth(next);
      setPhase('ready');
    } catch (err) {
      if (isApiError(err, 'QR_INVALID') || isApiError(err, 'VALIDATION_ERROR')) setPhase('invalid');
      else {
        setJoinError(errorMessage(err));
        setPhase('error');
      }
    } finally {
      joining.current = false;
    }
  }, [qrToken]);

  useEffect(() => {
    if (!loadGuestAuth(qrToken)) void join();
  }, [qrToken, join]);

  const token = auth?.token ?? null;
  const enabled = phase === 'ready' && Boolean(token);

  const session = useQuery({
    queryKey: ['guest', 'session', token],
    queryFn: ({ signal }) => request<GuestSessionView>('/guest/session', { token, signal }),
    enabled,
    // Safety net behind the event stream.
    refetchInterval: 60_000,
  });

  const menu = useQuery({
    queryKey: ['guest', 'menu', token],
    queryFn: ({ signal }) => request<GuestMenuDto>('/guest/menu', { token, signal }),
    enabled,
    staleTime: 60_000,
    // Time-windowed categories (breakfast, happy hour) open and close on their own.
    refetchInterval: 5 * 60_000,
  });

  /** Any guest call can discover that the token expired or the table was cleared. Returns true if it handled the error. */
  const recover = useCallback(
    (err: unknown): boolean => {
      if (isApiError(err, 'GUEST_TOKEN_INVALID')) {
        clearGuestAuth(qrToken);
        setAuth(null);
        void join();
        return true;
      }
      if (isApiError(err, 'SESSION_CLOSED')) {
        clearGuestAuth(qrToken);
        setAuth(null);
        // Closed while they were here: say goodbye. Closed long ago (a stale token from an earlier visit): start fresh.
        if (hadLiveSession.current) setPhase('closed');
        else void join();
        return true;
      }
      return false;
    },
    [qrToken, join],
  );

  useEffect(() => {
    if (session.data) hadLiveSession.current = true;
  }, [session.data]);
  useEffect(() => {
    if (session.error) recover(session.error);
  }, [session.error, recover]);

  const invalidate = useMemo(
    () => ({
      session: debounce(() => void qc.invalidateQueries({ queryKey: ['guest', 'session'] }), 100),
      menu: debounce(() => void qc.invalidateQueries({ queryKey: ['guest', 'menu'] }), 100),
    }),
    [qc],
  );

  const stream = useEventStream({
    path: enabled ? '/guest/stream' : null,
    token,
    onEvent: useCallback(
      (e: RealtimeEvent) => {
        if (e.type === 'menu.updated') invalidate.menu();
        else invalidate.session();
      },
      [invalidate],
    ),
    onOpen: useCallback(() => {
      invalidate.session();
      invalidate.menu();
    }, [invalidate]),
    onAuthError: useCallback(() => invalidate.session(), [invalidate]),
  });

  const restart = useCallback(() => {
    hadLiveSession.current = false;
    void join();
  }, [join]);

  return { phase, joinError, token, session, menu, stream, recover, restart, retryJoin: join };
}
