import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CognitoIdentityProviderClient,
  InitiateAuthCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import * as jwt from 'jsonwebtoken';
import jwksClient from 'jwks-rsa';

type CognitoIdPayload = jwt.JwtPayload & {
  sub?: string;
  email?: string;
  token_use?: string;
  aud?: string | string[];
  client_id?: string;
};

@Injectable()
export class CustomerCognitoService {
  private jwks: jwksClient.JwksClient | null = null;
  private issuer: string | null = null;

  constructor(private readonly config: ConfigService) {}

  private region(): string {
    return this.config.get<string>('COGNITO_REGION') || 'ap-south-1';
  }

  private customerPoolId(): string | null {
    const id =
      this.config.get<string>('COGNITO_CUSTOMER_USER_POOL_ID')?.trim() ||
      this.config.get<string>('COGNITO_USER_POOL_ID')?.trim();
    return id || null;
  }

  private storefrontClientId(): string | null {
    return this.config.get<string>('COGNITO_CLIENT_ID_STOREFRONT')?.trim() || null;
  }

  private ensureJwks(): { client: jwksClient.JwksClient; issuer: string } {
    const poolId = this.customerPoolId();
    if (!poolId) {
      throw new UnauthorizedException('Customer Cognito pool not configured');
    }
    const issuer = `https://cognito-idp.${this.region()}.amazonaws.com/${poolId}`;
    if (!this.jwks || this.issuer !== issuer) {
      this.issuer = issuer;
      this.jwks = jwksClient({
        cache: true,
        rateLimit: true,
        jwksRequestsPerMinute: 10,
        jwksUri: `${issuer}/.well-known/jwks.json`,
      });
    }
    return { client: this.jwks, issuer };
  }

  private asAudienceList(aud?: string | string[]): string[] {
    if (!aud) return [];
    return Array.isArray(aud) ? aud : [aud];
  }

  async verifyIdToken(idToken: string): Promise<{ sub: string; email?: string }> {
    const token = idToken?.trim();
    if (!token) throw new UnauthorizedException('idToken required');

    const { client, issuer } = this.ensureJwks();
    const decoded = jwt.decode(token, { complete: true });
    if (!decoded?.header?.kid) {
      throw new UnauthorizedException('Invalid token');
    }
    let payload: CognitoIdPayload;
    try {
      const key = await client.getSigningKey(decoded.header.kid);
      payload = jwt.verify(token, key.getPublicKey(), {
        issuer,
        algorithms: ['RS256'],
      }) as CognitoIdPayload;
    } catch {
      throw new UnauthorizedException('Invalid or expired session');
    }

    if (payload.token_use && payload.token_use !== 'id') {
      throw new UnauthorizedException('ID token required');
    }

    const clientId = this.storefrontClientId();
    if (!clientId) {
      throw new UnauthorizedException('Customer Cognito client not configured');
    }
    const audiences = [
      ...this.asAudienceList(payload.aud),
      ...(payload.client_id ? [payload.client_id] : []),
    ];
    if (!audiences.includes(clientId)) {
      throw new UnauthorizedException('Token audience not allowed');
    }

    if (!payload.sub) throw new UnauthorizedException('Invalid token subject');
    return { sub: payload.sub, email: payload.email };
  }

  async refreshSession(refreshToken: string): Promise<{
    accessToken: string;
    refreshToken: string;
  }> {
    const rt = refreshToken?.trim();
    if (!rt) throw new UnauthorizedException('Refresh token required');
    const clientId = this.storefrontClientId();
    if (!clientId) {
      throw new UnauthorizedException('Customer Cognito client not configured');
    }
    const client = new CognitoIdentityProviderClient({ region: this.region() });
    const res = await client.send(
      new InitiateAuthCommand({
        AuthFlow: 'REFRESH_TOKEN_AUTH',
        ClientId: clientId,
        AuthParameters: { REFRESH_TOKEN: rt },
      }),
    );
    const idToken = res.AuthenticationResult?.IdToken;
    if (!idToken) throw new UnauthorizedException('Cognito refresh failed');
    return {
      accessToken: idToken,
      refreshToken: res.AuthenticationResult?.RefreshToken || rt,
    };
  }
}
