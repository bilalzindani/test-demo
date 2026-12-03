export const ROLES = ['OWNER', 'MANAGER', 'KITCHEN', 'WAITER', 'CASHIER'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  OWNER: 'Owner',
  MANAGER: 'Manager',
  KITCHEN: 'Kitchen',
  WAITER: 'Waiter',
  CASHIER: 'Cashier',
};

/** The permission matrix from plan.md §4. The server enforces it; the client only uses it to hide UI. */
export const PERMISSIONS = {
  'kds.operate': ['OWNER', 'MANAGER', 'KITCHEN'],
  'orders.serve': ['OWNER', 'MANAGER', 'KITCHEN', 'WAITER', 'CASHIER'],
  'orders.cancel': ['OWNER', 'MANAGER'],
  'menu.availability': ['OWNER', 'MANAGER', 'KITCHEN'],
  'requests.handle': ['OWNER', 'MANAGER', 'WAITER', 'CASHIER'],
  'payments.handle': ['OWNER', 'MANAGER', 'WAITER', 'CASHIER'],
  'menu.manage': ['OWNER', 'MANAGER'],
  'tables.manage': ['OWNER', 'MANAGER'],
  'reviews.manage': ['OWNER', 'MANAGER'],
  'analytics.view': ['OWNER', 'MANAGER'],
  'staff.manage': ['OWNER', 'MANAGER'],
  'settings.view': ['OWNER', 'MANAGER'],
  'settings.manage': ['OWNER'],
  'audit.view': ['OWNER'],
  'reports.send': ['OWNER', 'MANAGER'],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

/** Which surface a role lands on after login. */
export function homePathFor(role: Role): string {
  switch (role) {
    case 'KITCHEN':
      return '/kitchen';
    case 'WAITER':
    case 'CASHIER':
      return '/floor';
    default:
      return '/admin';
  }
}

/** A manager may manage everyone except owners; an owner may manage everyone. */
export function canManageRole(actor: Role, target: Role): boolean {
  if (actor === 'OWNER') return true;
  if (actor === 'MANAGER') return target !== 'OWNER';
  return false;
}
