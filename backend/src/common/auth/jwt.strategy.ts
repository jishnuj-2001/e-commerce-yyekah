import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { StaffRole } from '@prisma/client';
import { passportJwtSecret } from 'jwks-rsa';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AuthUser } from './current-user.decorator';

type CognitoPayload = {
  sub: string;
  email?: string;
  aud?: string | string[];
  client_id?: string;
  token_use?: string;
  'cognito:groups'?: string[];
};

function mapGroupsToRole(groups: string[] = []): StaffRole {
  const normalized = groups.map((g) => g.toUpperCase());
  if (normalized.includes('OWNER')) return StaffRole.OWNER;
  if (normalized.includes('ADMIN')) return StaffRole.ADMIN;
  if (normalized.includes('OPS')) return StaffRole.OPS;
  if (normalized.includes('VIEWER')) return StaffRole.VIEWER;
  return StaffRole.CUSTOMER;
}

function asAudienceList(aud?: string | string[]): string[] {
  if (!aud) return [];
  return Array.isArray(aud) ? aud : [aud];
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  private readonly allowedClientIds: Set<string>;

  constructor(config: ConfigService) {
    const region = config.get<string>('COGNITO_REGION') || 'ap-south-1';
    const userPoolId = config.get<string>('COGNITO_USER_POOL_ID');
    const authDisabled = config.get<string>('AUTH_DISABLED') === 'true';

    const clients = [
      config.get<string>('COGNITO_CLIENT_ID_CONSOLE'),
      config.get<string>('COGNITO_CLIENT_ID_STOREFRONT'),
    ].filter(Boolean) as string[];
    // Assigned after super() — store on this via closure for validate
    const allowed = new Set(clients);

    if (!userPoolId || authDisabled) {
      super({
        jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
        ignoreExpiration: true,
        secretOrKey: 'local-dev-only-not-for-production',
      });
      this.allowedClientIds = allowed;
      return;
    }

    const issuer = `https://cognito-idp.${region}.amazonaws.com/${userPoolId}`;
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      issuer,
      algorithms: ['RS256'],
      secretOrKeyProvider: passportJwtSecret({
        cache: true,
        rateLimit: true,
        jwksRequestsPerMinute: 10,
        jwksUri: `${issuer}/.well-known/jwks.json`,
      }),
    });
    this.allowedClientIds = allowed;
  }

  validate(payload: CognitoPayload): AuthUser {
    if (payload.token_use && payload.token_use !== 'id') {
      // Prefer ID tokens (email + groups). Access tokens use client_id.
      if (payload.token_use !== 'access') {
        throw new UnauthorizedException('Unsupported token_use');
      }
    }

    const audiences = [
      ...asAudienceList(payload.aud),
      ...(payload.client_id ? [payload.client_id] : []),
    ];
    if (this.allowedClientIds.size > 0) {
      const ok = audiences.some((a) => this.allowedClientIds.has(a));
      if (!ok) {
        throw new UnauthorizedException('Token audience not allowed');
      }
    }

    const groups = payload['cognito:groups'] ?? [];
    return {
      sub: payload.sub,
      email: payload.email,
      groups,
      role: mapGroupsToRole(groups),
    };
  }
}
