import {
  CognitoIdentityProviderClient,
  InitiateAuthCommand,
  RespondToAuthChallengeCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import type { StaffRole } from "@/lib/auth";

export function isCognitoAuthMode() {
  return (process.env.NEXT_PUBLIC_AUTH_MODE || "mock").toLowerCase() === "cognito";
}

function cognitoConfig() {
  const region = process.env.NEXT_PUBLIC_COGNITO_REGION || "ap-south-1";
  const userPoolId = process.env.NEXT_PUBLIC_COGNITO_USER_POOL_ID || "";
  const clientId = process.env.NEXT_PUBLIC_COGNITO_CLIENT_ID || "";
  return { region, userPoolId, clientId };
}

function decodeJwtPayload(token: string): Record<string, unknown> {
  const part = token.split(".")[1];
  if (!part) throw new Error("Invalid token");
  const json = atob(part.replace(/-/g, "+").replace(/_/g, "/"));
  return JSON.parse(json) as Record<string, unknown>;
}

function mapGroupsToRole(groups: string[] = []): StaffRole {
  const normalized = groups.map((g) => g.toUpperCase());
  if (normalized.includes("OWNER")) return "OWNER";
  if (normalized.includes("ADMIN")) return "ADMIN";
  if (normalized.includes("OPS")) return "OPS";
  if (normalized.includes("VIEWER")) return "VIEWER";
  throw new Error("No staff group on this account (OWNER/ADMIN/OPS/VIEWER)");
}

function looksLikeSub(value: string): boolean {
  // Cognito username is often the UUID sub when email is an alias
  return /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(value.trim());
}

function displayNameFromToken(
  payload: Record<string, unknown>,
  email: string,
): string {
  const candidates = [payload.name, payload.given_name, payload.preferred_username]
    .map((v) => (typeof v === "string" ? v.trim() : ""))
    .filter(Boolean);
  for (const c of candidates) {
    if (!looksLikeSub(c)) return c;
  }
  const local = email.split("@")[0] || "Staff";
  // "nandupvr6" → keep readable; don't invent casing
  return local;
}

export type CognitoPasswordChallenge = {
  needsNewPassword: true;
  session: string;
  email: string;
};

export type CognitoLoginTokens = {
  needsNewPassword: false;
  sub: string;
  email: string;
  name: string;
  role: StaffRole;
  idToken: string;
  accessToken: string;
  refreshToken?: string;
};

function tokensFromIdToken(
  idToken: string,
  accessToken: string,
  refreshToken: string | undefined,
  fallbackEmail: string,
): Omit<CognitoLoginTokens, "needsNewPassword"> {
  const payload = decodeJwtPayload(idToken);
  const groups = (payload["cognito:groups"] as string[]) || [];
  const role = mapGroupsToRole(groups);
  const sub = String(payload.sub || "");
  const tokenEmail = String(payload.email || fallbackEmail);
  const name = displayNameFromToken(payload, tokenEmail);
  return {
    sub,
    email: tokenEmail,
    name,
    role,
    idToken,
    accessToken,
    refreshToken,
  };
}

export async function cognitoPasswordLogin(
  email: string,
  password: string,
  opts?: { newPassword?: string; session?: string },
): Promise<CognitoPasswordChallenge | CognitoLoginTokens> {
  const { region, clientId, userPoolId } = cognitoConfig();
  if (!clientId || !userPoolId) {
    throw new Error("Cognito env not configured (NEXT_PUBLIC_COGNITO_*)");
  }

  const client = new CognitoIdentityProviderClient({ region });
  const username = email.trim();

  if (opts?.session && opts.newPassword) {
    const res = await client.send(
      new RespondToAuthChallengeCommand({
        ClientId: clientId,
        ChallengeName: "NEW_PASSWORD_REQUIRED",
        Session: opts.session,
        ChallengeResponses: {
          USERNAME: username,
          NEW_PASSWORD: opts.newPassword,
        },
      }),
    );
    if (res.ChallengeName) {
      throw new Error(
        `Auth challenge required: ${res.ChallengeName}. Complete in Cognito console first.`,
      );
    }
    const idToken = res.AuthenticationResult?.IdToken;
    const accessToken = res.AuthenticationResult?.AccessToken;
    const refreshToken = res.AuthenticationResult?.RefreshToken;
    if (!idToken || !accessToken) {
      throw new Error("Cognito did not return tokens");
    }
    return {
      needsNewPassword: false,
      ...tokensFromIdToken(idToken, accessToken, refreshToken, username),
    };
  }

  const res = await client.send(
    new InitiateAuthCommand({
      AuthFlow: "USER_PASSWORD_AUTH",
      ClientId: clientId,
      AuthParameters: {
        USERNAME: username,
        PASSWORD: password,
      },
    }),
  );

  if (res.ChallengeName === "NEW_PASSWORD_REQUIRED" && res.Session) {
    return {
      needsNewPassword: true,
      session: res.Session,
      email: username,
    };
  }

  if (res.ChallengeName) {
    throw new Error(
      `Auth challenge required: ${res.ChallengeName}. Complete in Cognito console first.`,
    );
  }

  const idToken = res.AuthenticationResult?.IdToken;
  const accessToken = res.AuthenticationResult?.AccessToken;
  const refreshToken = res.AuthenticationResult?.RefreshToken;
  if (!idToken || !accessToken) {
    throw new Error("Cognito did not return tokens");
  }

  return {
    needsNewPassword: false,
    ...tokensFromIdToken(idToken, accessToken, refreshToken, username),
  };
}

/** Exchange Cognito refresh token for new id/access tokens (no password). */
export async function cognitoRefreshTokens(refreshToken: string) {
  const { region, clientId, userPoolId } = cognitoConfig();
  if (!clientId || !userPoolId) {
    throw new Error("Cognito env not configured (NEXT_PUBLIC_COGNITO_*)");
  }

  const client = new CognitoIdentityProviderClient({ region });
  const res = await client.send(
    new InitiateAuthCommand({
      AuthFlow: "REFRESH_TOKEN_AUTH",
      ClientId: clientId,
      AuthParameters: {
        REFRESH_TOKEN: refreshToken,
      },
    }),
  );

  if (res.ChallengeName) {
    throw new Error(`Auth challenge on refresh: ${res.ChallengeName}`);
  }

  const idToken = res.AuthenticationResult?.IdToken;
  const accessToken = res.AuthenticationResult?.AccessToken;
  if (!idToken || !accessToken) {
    throw new Error("Cognito refresh did not return tokens");
  }

  // Cognito often omits a new refresh token; keep the existing one.
  const nextRefresh =
    res.AuthenticationResult?.RefreshToken || refreshToken;

  const payload = decodeJwtPayload(idToken);
  const groups = (payload["cognito:groups"] as string[]) || [];
  const role = mapGroupsToRole(groups);
  const sub = String(payload.sub || "");
  const tokenEmail = String(payload.email || "");
  const name = displayNameFromToken(payload, tokenEmail || "staff");

  return {
    sub,
    email: tokenEmail,
    name,
    role,
    idToken,
    accessToken,
    refreshToken: nextRefresh,
  };
}

export function isJwtExpiredOrNearExpiry(
  token: string,
  skewSec = 60,
): boolean {
  try {
    const payload = decodeJwtPayload(token);
    const exp = Number(payload.exp);
    if (!Number.isFinite(exp)) return true;
    return exp * 1000 <= Date.now() + skewSec * 1000;
  } catch {
    return true;
  }
}
