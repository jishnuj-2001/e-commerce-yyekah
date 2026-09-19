import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AdminAddUserToGroupCommand,
  AdminCreateUserCommand,
  AdminDeleteUserCommand,
  CognitoIdentityProviderClient,
  InitiateAuthCommand,
  UsernameExistsException,
} from '@aws-sdk/client-cognito-identity-provider';
import { StaffRole } from '@prisma/client';
import * as jwt from 'jsonwebtoken';
import { resolveCustomerJwtSecret } from './customer-jwt-secret';

function parseRole(value?: string): StaffRole {
  const upper = (value || 'VIEWER').toUpperCase();
  if (upper in StaffRole && upper !== 'CUSTOMER') {
    return StaffRole[upper as keyof typeof StaffRole];
  }
  return StaffRole.VIEWER;
}

export type StaffCognitoGroup = 'ADMIN' | 'OPS' | 'VIEWER';

function cognitoMessage(err: unknown, fallback: string) {
  const msg = err instanceof Error ? err.message : fallback;
  return msg.replace(/^.*Exception:\s*/i, '');
}

@Injectable()
export class StaffAuthService {
  constructor(private readonly config: ConfigService) {}

  private jwtSecret() {
    return resolveCustomerJwtSecret(this.config);
  }

  mockAuthEnabled() {
    return this.config.get<string>('AUTH_DISABLED') === 'true';
  }

  private region() {
    return this.config.get<string>('COGNITO_REGION') || 'ap-south-1';
  }

  staffPoolId(): string | null {
    const id =
      this.config.get<string>('COGNITO_STAFF_USER_POOL_ID')?.trim() ||
      this.config.get<string>('COGNITO_USER_POOL_ID')?.trim();
    return id || null;
  }

  private client() {
    return new CognitoIdentityProviderClient({ region: this.region() });
  }

  /**
   * Create the staff pool user (Cognito invite email + temp password).
   * Returns created=false when the email already exists in the pool.
   */
  async inviteStaffUser(
    email: string,
    name: string,
    group: StaffCognitoGroup,
  ): Promise<{ created: boolean }> {
    if (this.mockAuthEnabled()) {
      return { created: false };
    }
    const poolId = this.staffPoolId();
    if (!poolId) {
      throw new BadRequestException(
        'Staff Cognito pool is not configured. Set COGNITO_STAFF_USER_POOL_ID.',
      );
    }
    const username = email.trim().toLowerCase();
    const client = this.client();
    let created = false;
    try {
      await client.send(
        new AdminCreateUserCommand({
          UserPoolId: poolId,
          Username: username,
          DesiredDeliveryMediums: ['EMAIL'],
          UserAttributes: [
            { Name: 'email', Value: username },
            { Name: 'email_verified', Value: 'true' },
            { Name: 'name', Value: name },
          ],
        }),
      );
      created = true;
    } catch (err) {
      if (err instanceof UsernameExistsException) {
        created = false;
      } else {
        throw new BadRequestException(
          cognitoMessage(err, 'Cognito invite failed'),
        );
      }
    }

    try {
      await client.send(
        new AdminAddUserToGroupCommand({
          UserPoolId: poolId,
          Username: username,
          GroupName: group,
        }),
      );
    } catch (err) {
      if (created) {
        await this.deleteStaffUser(username).catch(() => undefined);
      }
      throw new BadRequestException(
        cognitoMessage(err, 'Could not assign Cognito group'),
      );
    }

    return { created };
  }

  async deleteStaffUser(email: string) {
    if (this.mockAuthEnabled()) return;
    const poolId = this.staffPoolId();
    if (!poolId) return;
    await this.client().send(
      new AdminDeleteUserCommand({
        UserPoolId: poolId,
        Username: email.trim().toLowerCase(),
      }),
    );
  }

  /** Dev mock console login — signed HttpOnly cookie, no Cognito. */
  issueMockSession(roleInput: string) {
    if (!this.mockAuthEnabled()) {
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
    return {
      accessToken,
      refreshToken: null as string | null,
      role,
      sub,
      email,
    };
  }

  verifyMockAccessToken(token: string): {
    sub: string;
    email: string;
    role: StaffRole;
    groups: string[];
  } | null {
    if (!this.mockAuthEnabled()) return null;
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
    if (this.mockAuthEnabled()) {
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
    const clientId = this.config.get<string>('COGNITO_CLIENT_ID_CONSOLE');
    if (!clientId) {
      throw new UnauthorizedException('Cognito console client not configured');
    }
    const client = this.client();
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
