import { useCallback, useMemo, type ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { can, homePathFor, type MeResponse, type Permission, type RealtimeEvent } from '@tableflow/shared';
import { isApiError, request } from './api';
import { debounce, useEventStream, type StreamStatus } from './sse';
import { PageSpinner } from '../components/ui';

export const meQuery = {
  queryKey: ['me'] as const,
  queryFn: async (): Promise<MeResponse | null> => {
    try {
      return await request<MeResponse>('/auth/me');
    } catch (err) {
      if (isApiError(err) && err.status === 401) return null;
      throw err;
    }
  },
  staleTime: 60_000,
};

export function useMe() {
  return useQuery(meQuery);
}

/** The signed-in staff member. Only call below <RequireStaff>. */
export function useStaff(): MeResponse {
  const { data } = useMe();
  if (!data) throw new Error('useStaff used outside <RequireStaff>');
  return data;
}

/** Route guard: signed in, and (optionally) holding a permission; otherwise send them where they belong. */
export function RequireStaff({ permission, children }: { permission?: Permission; children?: ReactNode }) {
  const { data, isPending, isError } = useMe();
  const location = useLocation();
  if (isPending) return <PageSpinner />;
  if (isError || !data)
    return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  if (permission && !can(data.user.role, permission))
    return <Navigate to={homePathFor(data.user.role)} replace />;
  return <>{children ?? <Outlet />}</>;
}

/** Which cached queries each realtime event makes stale. Events are hints; the queries re-read the truth. */
const INVALIDATES: Record<RealtimeEvent['type'], string[][]> = {
  'order.created': [['orders'], ['floor'], ['session']],
  'order.updated': [['orders'], ['floor'], ['session']],
  'request.created': [['requests'], ['floor'], ['session']],
  'request.updated': [['requests'], ['floor'], ['session']],
  'session.updated': [['floor'], ['session'], ['sessions']],
  'payment.updated': [['floor'], ['session'], ['sessions'], ['analytics']],
  'table.updated': [['floor'], ['tables']],
  'menu.updated': [['menu'], ['admin-menu']],
  'review.created': [['reviews'], ['analytics']],
};

/** Subscribes a staff screen to the restaurant's event stream and keeps its queries fresh. */
export function useStaffRealtime(onEvent?: (e: RealtimeEvent) => void): StreamStatus {
  const qc = useQueryClient();
  const flush = useMemo(() => {
    const pending = new Set<string>();
    const run = debounce(() => {
      for (const key of pending) void qc.invalidateQueries({ queryKey: JSON.parse(key) as string[] });
      pending.clear();
    }, 120);
    return (keys: string[][]) => {
      keys.forEach((k) => pending.add(JSON.stringify(k)));
      run();
    };
  }, [qc]);

  return useEventStream({
    path: '/staff/stream',
    onEvent: useCallback(
      (e: RealtimeEvent) => {
        flush(INVALIDATES[e.type] ?? []);
        onEvent?.(e);
      },
      [flush, onEvent],
    ),
    onOpen: useCallback(() => void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'me' }), [qc]),
    onAuthError: useCallback(() => void qc.invalidateQueries({ queryKey: ['me'] }), [qc]),
  });
}
