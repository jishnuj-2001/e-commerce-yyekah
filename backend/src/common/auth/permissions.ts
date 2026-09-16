export const CONSOLE_PERMISSIONS = [
  'dashboard',
  'orders.read',
  'orders.write',
  'pick_pack',
  'warehouses',
  'inventory',
  'customers',
  'support',
  'catalog',
  'media',
  'master_data',
  'reviews',
  'content',
  'announcements',
  'promotions',
  'finance',
  'email',
  'settings.store',
  'iam',
  'audit',
] as const;

export type ConsolePermission = (typeof CONSOLE_PERMISSIONS)[number];

export const PERMISSION_CATALOG: {
  key: ConsolePermission;
  label: string;
  group: string;
}[] = [
  { key: 'dashboard', label: 'Dashboard', group: 'Overview' },
  { key: 'orders.read', label: 'Orders — view', group: 'Fulfilment' },
  { key: 'orders.write', label: 'Orders — update', group: 'Fulfilment' },
  { key: 'pick_pack', label: 'Pick & pack', group: 'Fulfilment' },
  { key: 'warehouses', label: 'Warehouses', group: 'Fulfilment' },
  { key: 'inventory', label: 'Inventory', group: 'Fulfilment' },
  { key: 'customers', label: 'Customers', group: 'Support' },
  { key: 'support', label: 'Support tickets', group: 'Support' },
  { key: 'catalog', label: 'Products', group: 'Catalog' },
  { key: 'media', label: 'Media', group: 'Catalog' },
  { key: 'master_data', label: 'Master data', group: 'Catalog' },
  { key: 'reviews', label: 'Reviews', group: 'Catalog' },
  { key: 'content', label: 'Store content', group: 'Marketing' },
  { key: 'announcements', label: 'Announcements', group: 'Marketing' },
  { key: 'promotions', label: 'Promotions', group: 'Marketing' },
  { key: 'finance', label: 'Finance', group: 'Finance' },
  { key: 'email', label: 'Email', group: 'Admin' },
  { key: 'settings.store', label: 'Store settings', group: 'Admin' },
  { key: 'iam', label: 'Access (IAM)', group: 'Admin' },
  { key: 'audit', label: 'Audit log', group: 'Admin' },
];

export const OPS_PERMISSIONS: ConsolePermission[] = [
  'dashboard',
  'orders.read',
  'orders.write',
  'pick_pack',
  'warehouses',
  'inventory',
  'customers',
  'support',
  'reviews',
  'email',
];

export const VIEWER_PERMISSIONS: ConsolePermission[] = [
  'dashboard',
  'orders.read',
  'customers',
  'support',
  'reviews',
  'email',
];

/** Named Administrator role — all catalog keys, not the OWNER `*` bypass. */
export const ADMINISTRATOR_PERMISSIONS: ConsolePermission[] = [
  ...CONSOLE_PERMISSIONS,
];

export function parsePermissionList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((x): x is string => typeof x === 'string');
}

/** DB staff: only OWNER is uncapped. Everyone else uses their Console role. */
export function permissionsForDbStaff(
  role: string,
  consoleRolePermissions: unknown,
): string[] {
  if (role === 'OWNER') return ['*'];
  return parsePermissionList(consoleRolePermissions);
}

/** Local mock login — ADMIN maps to Administrator keys, not `*`. */
export function mockPermissionsForRole(role: string): string[] {
  if (role === 'OWNER') return ['*'];
  if (role === 'ADMIN') return [...ADMINISTRATOR_PERMISSIONS];
  if (role === 'OPS') return [...OPS_PERMISSIONS];
  if (role === 'VIEWER') return [...VIEWER_PERMISSIONS];
  return [];
}

export function mockConsoleRoleName(role: string): string | null {
  if (role === 'OWNER') return 'Owner';
  if (role === 'ADMIN') return 'Administrator';
  if (role === 'OPS') return 'Ops';
  if (role === 'VIEWER') return 'Viewer';
  return null;
}

export function hasPermission(
  granted: string[] | undefined,
  needed: string,
  superuser: boolean,
): boolean {
  if (superuser) return true;
  if (!granted?.length) return false;
  if (granted.includes('*')) return true;
  return granted.includes(needed);
}
