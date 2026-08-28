import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { StaffRole } from '@prisma/client';
import { passportJwtSecret } from 'jwks-rsa';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { Request } from 'express';
import { STAFF_ACCESS_COOKIE } from './session-cookies';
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

function staffTokenFromRequest(req: Request): string | null {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    return header.slice(7);
  }
  const cookie = req.cookies?.[STAFF_ACCESS_COOKIE];
  return typeof cookie === 'string' && cookie.length > 0 ? cookie : null;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  private readonly allowedClientIds: Set<string>;

  constructor(config: ConfigService) {
    const region = config.get<string>('COGNITO_REGION') || 'ap-south-1';
    const userPoolId =
      config.get<string>('COGNITO_STAFF_USER_POOL_ID')?.trim() ||
      config.get<string>('COGNITO_USER_POOL_ID');
    const authDisabled = config.get<string>('AUTH_DISABLED') === 'true';

    const clients = [config.get<string>('COGNITO_CLIENT_ID_CONSOLE')]
      .filter(Boolean) as string[];
    const allowed = new Set(clients);

    const jwtFromRequest = ExtractJwt.fromExtractors([
      (req: Request) => staffTokenFromRequest(req),
    ]);

    if (!userPoolId || authDisabled) {
      super({
        jwtFromRequest,
        ignoreExpiration: true,
        secretOrKey: 'local-dev-only-not-for-production',
      });
      this.allowedClientIds = allowed;
      return;
    }

    const issuer = `https://cognito-idp.${region}.amazonaws.com/${userPoolId}`;
    super({
      jwtFromRequest,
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
