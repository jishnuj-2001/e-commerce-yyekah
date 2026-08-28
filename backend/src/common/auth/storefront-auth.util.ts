import { ConfigService } from '@nestjs/config';

export function isTruthyFlag(raw: string | undefined): boolean {
  const v = (raw ?? '').trim().toLowerCase();
  return v === 'true' || v === '1' || v === 'yes';
}

/** Mock storefront OTP (123456) vs Cognito passwordless email OTP. */
export function isStorefrontTestAuth(config: ConfigService): boolean {
  const primary = config.get<string>('STOREFRONT_TEST_AUTH');
  if (primary !== undefined && primary !== '') {
    return isTruthyFlag(primary);
  }
  return isTruthyFlag(config.get<string>('TEST_OTP'));
}
