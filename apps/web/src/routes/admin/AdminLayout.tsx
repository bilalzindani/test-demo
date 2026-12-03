import { NavLink, Outlet } from 'react-router';
import {
  ChartColumnBig,
  ClipboardList,
  History,
  QrCode,
  Settings,
  Star,
  UsersRound,
  UtensilsCrossed,
} from 'lucide-react';
import { can, type Permission } from '@tableflow/shared';
import { cn } from '../../components/ui';
import { StaffBar, StaffTabs } from '../../components/StaffBar';
import { useStaff, useStaffRealtime } from '../../lib/staff';

const NAV: { to: string; label: string; icon: typeof ChartColumnBig; perm: Permission; end?: boolean }[] = [
  { to: '/admin', label: 'Overview', icon: ChartColumnBig, perm: 'analytics.view', end: true },
  { to: '/admin/orders', label: 'Orders', icon: ClipboardList, perm: 'analytics.view' },
  { to: '/admin/menu', label: 'Menu', icon: UtensilsCrossed, perm: 'menu.manage' },
  { to: '/admin/tables', label: 'Tables & QR', icon: QrCode, perm: 'tables.manage' },
  { to: '/admin/staff', label: 'Staff', icon: UsersRound, perm: 'staff.manage' },
  { to: '/admin/reviews', label: 'Reviews', icon: Star, perm: 'reviews.manage' },
  { to: '/admin/settings', label: 'Settings', icon: Settings, perm: 'settings.view' },
  { to: '/admin/audit', label: 'Audit log', icon: History, perm: 'audit.view' },
];

export default function AdminLayout() {
  const { user } = useStaff();
  const status = useStaffRealtime();
  const items = NAV.filter((n) => can(user.role, n.perm));

  return (
    <div className="min-h-dvh bg-stone-100 pb-14 md:pb-0">
      <StaffBar title="Dashboard" status={status} />
      <nav
        className="scrollbar-none sticky top-14 z-20 flex gap-1 overflow-x-auto border-b border-stone-200 bg-white px-2 py-2 lg:hidden"
        aria-label="Dashboard sections"
      >
        {items.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            className={({ isActive }) =>
              cn(
                'shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium',
                isActive ? 'bg-stone-900 text-white' : 'text-stone-600',
              )
            }
          >
            {n.label}
          </NavLink>
        ))}
      </nav>
      <div className="mx-auto flex max-w-[1400px]">
        <aside
          className="sticky top-14 hidden h-[calc(100dvh-3.5rem)] w-56 shrink-0 border-r border-stone-200 bg-white p-3 lg:block"
          aria-label="Dashboard sections"
        >
          <ul className="space-y-0.5">
            {items.map((n) => (
              <li key={n.to}>
                <NavLink
                  to={n.to}
                  end={n.end}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition',
                      isActive
                        ? 'bg-stone-900 text-white'
                        : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900',
                    )
                  }
                >
                  <n.icon className="size-4" /> {n.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </aside>
        <main className="min-w-0 flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
      <StaffTabs />
    </div>
  );
}
