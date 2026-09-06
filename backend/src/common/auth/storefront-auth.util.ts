import { ConfigService } from '@nestjs/config';

export function isTruthyFlag(raw: string | undefined): boolean {
  const v = (raw ?? '').trim().toLowerCase();
  return v === 'true' || v === '1' || v === 'yes';
}

/** Mock storefront OTP (123456) vs Cognito passwordless email OTP. */
export function isStorefrontTestAuth(config: ConfigService): boolean {
  const envName = (config.get<string>('ENV_NAME') || '').trim().toLowerCase();
  if (envName === 'prod' || envName === 'production') return false;
  if (envName === 'dev' || envName === 'qa' || envName === 'staging') {
    return true;
  }
  const node = (process.env.NODE_ENV || '').toLowerCase();
  if (node !== 'production') return true;
  const primary = config.get<string>('STOREFRONT_TEST_AUTH');
  if (primary !== undefined && primary !== '') {
    return isTruthyFlag(primary);
  }
  return isTruthyFlag(config.get<string>('TEST_OTP'));
}
