import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CognitoIdentityProviderClient,
  InitiateAuthCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { StaffRole } from '@prisma/client';
import * as jwt from 'jsonwebtoken';

function parseRole(value?: string): StaffRole {
  const upper = (value || 'VIEWER').toUpperCase();
  if (upper in StaffRole && upper !== 'CUSTOMER') {
    return StaffRole[upper as keyof typeof StaffRole];
  }
  return StaffRole.VIEWER;
}

@Injectable()
export class StaffAuthService {
  constructor(private readonly config: ConfigService) {}

  private jwtSecret() {
    return (
      this.config.get<string>('CUSTOMER_JWT_SECRET') ||
      'yyekah-dev-customer-secret-change-me'
    );
  }

  /** Dev mock console login — signed HttpOnly cookie, no Cognito. */
  issueMockSession(roleInput: string) {
    if (this.config.get<string>('AUTH_DISABLED') !== 'true') {
      throw new ForbiddenException('Mock login is disabled');
    }
    const role = parseRole(roleInput);
    const sub = `local-mock-${role}`;
    const email = `${String(role).toLowerCase()}@yyekah.local`;
    const accessToken = jwt.sign(
      {
        sub,
        email,
        role,
        groups: [role],
        typ: 'staff_mock',
      },
      this.jwtSecret(),
      { expiresIn: '7d' },
    );
    return { accessToken, refreshToken: null as string | null, role, sub, email };
  }

  verifyMockAccessToken(token: string): {
    sub: string;
    email: string;
    role: StaffRole;
    groups: string[];
  } | null {
    if (this.config.get<string>('AUTH_DISABLED') !== 'true') return null;
    try {
      const payload = jwt.verify(token, this.jwtSecret()) as {
        sub?: string;
        email?: string;
        role?: StaffRole;
        groups?: string[];
        typ?: string;
      };
      if (payload.typ !== 'staff_mock' || !payload.sub) return null;
      const role = parseRole(payload.role);
      return {
        sub: payload.sub,
        email: payload.email || `${String(role).toLowerCase()}@yyekah.local`,
        role,
        groups: payload.groups ?? [role],
      };
    } catch {
      return null;
    }
  }

  /** Persist Cognito id + refresh tokens in HttpOnly cookies (console login). */
  acceptCognitoSession(input: {
    idToken: string;
    refreshToken?: string | null;
  }) {
    if (this.config.get<string>('AUTH_DISABLED') === 'true') {
      throw new ForbiddenException('Use mock login when AUTH_DISABLED=true');
    }
    const idToken = input.idToken?.trim();
    if (!idToken) throw new UnauthorizedException('idToken required');
    return {
      accessToken: idToken,
      refreshToken: input.refreshToken?.trim() || null,
    };
  }

  async refreshCognitoSession(refreshToken: string) {
    const region = this.config.get<string>('COGNITO_REGION') || 'ap-south-1';
    const clientId = this.config.get<string>('COGNITO_CLIENT_ID_CONSOLE');
    if (!clientId) {
      throw new UnauthorizedException('Cognito console client not configured');
    }
    const client = new CognitoIdentityProviderClient({ region });
    const res = await client.send(
      new InitiateAuthCommand({
        AuthFlow: 'REFRESH_TOKEN_AUTH',
        ClientId: clientId,
        AuthParameters: { REFRESH_TOKEN: refreshToken },
      }),
    );
    const idToken = res.AuthenticationResult?.IdToken;
    if (!idToken) {
      throw new UnauthorizedException('Cognito refresh failed');
    }
    return {
      accessToken: idToken,
      refreshToken: res.AuthenticationResult?.RefreshToken || refreshToken,
    };
  }
}
