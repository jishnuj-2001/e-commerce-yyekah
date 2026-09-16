import { ConfigService } from '@nestjs/config';

export function isTruthyFlag(raw: string | undefined): boolean {
  const v = (raw ?? '').trim().toLowerCase();
  return v === 'true' || v === '1' || v === 'yes';
}

/**
 * API OTP path (`STOREFRONT_TEST_AUTH=true`) vs Cognito passwordless email OTP.
 * Unset defaults to false (Cognito + Brevo). CI storefront may still build with the public flag true.
 */
export function isStorefrontTestAuth(config: ConfigService): boolean {
  const primary = config.get<string>('STOREFRONT_TEST_AUTH');
  if (primary !== undefined && primary !== '') {
    return isTruthyFlag(primary);
  }
  return false;
}
