import { SetMetadata } from '@nestjs/common';

export const PERMISSION_KEY = 'console_permission';

/** Feature key(s) checked by PermissionsGuard. OWNER (`*`) always passes. Array = any-of. */
export const RequirePermission = (permission: string | string[]) =>
  SetMetadata(PERMISSION_KEY, permission);
