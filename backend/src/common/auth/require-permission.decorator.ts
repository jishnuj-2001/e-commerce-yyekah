import { SetMetadata } from '@nestjs/common';

export const PERMISSION_KEY = 'console_permission';

/** Feature key checked by PermissionsGuard. OWNER/ADMIN always pass. */
export const RequirePermission = (permission: string) =>
  SetMetadata(PERMISSION_KEY, permission);
