import { createBrowserRouter, Navigate } from 'react-router';
import { RequireStaff } from './lib/staff';
import { RouteError } from './routes/RouteError';

/** Each surface is its own chunk: a guest's phone never downloads the dashboard. */
const page = (load: () => Promise<{ default: React.ComponentType }>) => async () => ({
  Component: (await load()).default,
});

export const router = createBrowserRouter([
  {
    errorElement: <RouteError />,
    children: [
      { path: '/', lazy: page(() => import('./routes/Landing')) },
      { path: '/t/:qrToken', lazy: page(() => import('./routes/guest/GuestApp')) },
      { path: '/pay/return', lazy: page(() => import('./routes/guest/PayReturn')) },
      { path: '/login', lazy: page(() => import('./routes/Login')) },
      {
        path: '/kitchen',
        element: <RequireStaff permission="kds.operate" />,
        children: [{ index: true, lazy: page(() => import('./routes/kitchen/Kitchen')) }],
      },
      {
        path: '/floor',
        element: <RequireStaff />,
        children: [{ index: true, lazy: page(() => import('./routes/floor/Floor')) }],
      },
      {
        path: '/admin/tables/print',
        element: <RequireStaff permission="tables.manage" />,
        children: [{ index: true, lazy: page(() => import('./routes/admin/PrintTables')) }],
      },
      {
        path: '/admin',
        element: <RequireStaff permission="settings.view" />,
        children: [
          {
            lazy: page(() => import('./routes/admin/AdminLayout')),
            children: [
              { index: true, lazy: page(() => import('./routes/admin/Overview')) },
              { path: 'orders', lazy: page(() => import('./routes/admin/Orders')) },
              { path: 'menu', lazy: page(() => import('./routes/admin/MenuEditor')) },
              { path: 'tables', lazy: page(() => import('./routes/admin/Tables')) },
              { path: 'staff', lazy: page(() => import('./routes/admin/Staff')) },
              { path: 'reviews', lazy: page(() => import('./routes/admin/Reviews')) },
              { path: 'settings', lazy: page(() => import('./routes/admin/Settings')) },
              { path: 'audit', lazy: page(() => import('./routes/admin/Audit')) },
              { path: '*', element: <Navigate to="/admin" replace /> },
            ],
          },
        ],
      },
      { path: '*', lazy: page(() => import('./routes/NotFound')) },
    ],
  },
]);
