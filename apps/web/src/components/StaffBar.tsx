import type { ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { LogOut } from 'lucide-react';
import { can, ROLE_LABELS } from '@tableflow/shared';
import { request } from '../lib/api';
import type { StreamStatus } from '../lib/sse';
import { useStaff } from '../lib/staff';
import { cn } from './ui';

export function LiveDot({ status, dark }: { status: StreamStatus; dark?: boolean }) {
  const label = status === 'open' ? 'Live' : status === 'connecting' ? 'Reconnecting…' : 'Offline';
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-xs font-medium',
        dark ? 'text-zinc-400' : 'text-stone-500',
      )}
      role="status"
    >
      <span
        className={cn(
          'size-2 rounded-full',
          status === 'open'
            ? 'bg-emerald-500'
            : status === 'connecting'
              ? 'animate-pulse bg-amber-500'
              : 'bg-red-500',
        )}
      />
      {label}
    </span>
  );
}

/** Top bar shared by the kitchen display, floor and dashboard. Shows only the surfaces the role can use. */
export function StaffBar({
  title,
  status,
  dark,
  children,
}: {
  title: string;
  status: StreamStatus;
  dark?: boolean;
  children?: ReactNode;
}) {
  const { user, restaurant } = useStaff();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const links = [
    can(user.role, 'kds.operate') && { to: '/kitchen', label: 'Kitchen' },
    { to: '/floor', label: 'Floor' },
    can(user.role, 'settings.view') && { to: '/admin', label: 'Dashboard' },
  ].filter(Boolean) as { to: string; label: string }[];

  const logout = async () => {
    await request('/auth/logout', { method: 'POST' }).catch(() => undefined);
    qc.clear();
    navigate('/login', { replace: true });
  };

  return (
    <header
      className={cn(
        'sticky top-0 z-30 flex h-14 items-center gap-3 border-b px-3 sm:px-4 no-print',
        dark ? 'border-zinc-800 bg-zinc-950 text-zinc-100' : 'border-stone-200 bg-white',
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span
          className={cn(
            'grid size-8 shrink-0 place-items-center rounded-lg text-sm font-bold',
            dark ? 'bg-zinc-100 text-zinc-900' : 'bg-stone-900 text-white',
          )}
        >
          {restaurant.name.charAt(0)}
        </span>
        <div className="min-w-0 leading-tight">
          <p className="truncate text-sm font-semibold">{title}</p>
          <p className={cn('truncate text-xs', dark ? 'text-zinc-500' : 'text-stone-500')}>
            {restaurant.name}
          </p>
        </div>
        <LiveDot status={status} dark={dark} />
      </div>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-2">{children}</div>
      {links.length > 1 && (
        <nav
          className={cn(
            'hidden items-center gap-1 rounded-xl p-1 md:flex',
            dark ? 'bg-zinc-900' : 'bg-stone-100',
          )}
        >
          {links.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              className={({ isActive }) =>
                cn(
                  'rounded-lg px-3 py-1.5 text-sm font-medium',
                  isActive
                    ? dark
                      ? 'bg-zinc-700 text-white'
                      : 'bg-white text-stone-900 shadow-sm'
                    : dark
                      ? 'text-zinc-400 hover:text-white'
                      : 'text-stone-500 hover:text-stone-900',
                )
              }
            >
              {l.label}
            </NavLink>
          ))}
        </nav>
      )}
      <div className="flex items-center gap-1">
        <span
          className={cn(
            'hidden text-right text-xs leading-tight lg:block',
            dark ? 'text-zinc-400' : 'text-stone-500',
          )}
        >
          <span className={cn('block font-medium', dark ? 'text-zinc-200' : 'text-stone-800')}>
            {user.name}
          </span>
          {ROLE_LABELS[user.role]}
        </span>
        <button
          type="button"
          onClick={logout}
          aria-label="Sign out"
          title="Sign out"
          className={cn(
            'grid size-9 place-items-center rounded-lg',
            dark ? 'text-zinc-400 hover:bg-zinc-800 hover:text-white' : 'text-stone-500 hover:bg-stone-100',
          )}
        >
          <LogOut className="size-4" />
        </button>
      </div>
    </header>
  );
}

/** Mobile bottom nav for the same surfaces (waiters on phones). */
export function StaffTabs({ dark }: { dark?: boolean }) {
  const { user } = useStaff();
  const links = [
    can(user.role, 'kds.operate') && { to: '/kitchen', label: 'Kitchen' },
    { to: '/floor', label: 'Floor' },
    can(user.role, 'settings.view') && { to: '/admin', label: 'Dashboard' },
  ].filter(Boolean) as { to: string; label: string }[];
  if (links.length < 2) return null;
  return (
    <nav
      className={cn(
        'fixed inset-x-0 bottom-0 z-30 flex border-t md:hidden safe-bottom no-print',
        dark ? 'border-zinc-800 bg-zinc-950' : 'border-stone-200 bg-white',
      )}
    >
      {links.map((l) => (
        <NavLink
          key={l.to}
          to={l.to}
          className={({ isActive }) =>
            cn(
              'flex-1 py-2 text-center text-sm font-medium',
              isActive ? (dark ? 'text-white' : 'text-stone-900') : dark ? 'text-zinc-500' : 'text-stone-500',
            )
          }
        >
          {l.label}
        </NavLink>
      ))}
    </nav>
  );
}
