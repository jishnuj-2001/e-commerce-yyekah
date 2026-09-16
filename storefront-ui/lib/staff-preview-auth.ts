import {
  getApiUrl,
  getAuthMode,
  getCognitoConfig,
} from "@/lib/runtime-config";

export const STAFF_CREDS = { credentials: "include" as RequestCredentials };

export function isStaffCognitoPreview() {
  return getAuthMode() === "cognito";
}

export async function staffMockLogin(role = "OWNER") {
  const res = await fetch(`${getApiUrl()}/admin/auth/mock-login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    ...STAFF_CREDS,
    body: JSON.stringify({ role }),
  });
  if (!res.ok) throw new Error(`Staff login failed (${res.status})`);
}

export async function staffCognitoSession(input: {
  idToken: string;
  refreshToken?: string | null;
}) {
  const res = await fetch(`${getApiUrl()}/admin/auth/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    ...STAFF_CREDS,
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    let detail = `Could not start staff session (${res.status})`;
    try {
      const body = (await res.json()) as { message?: string | string[] };
      const msg = body?.message;
      if (typeof msg === "string" && msg.trim()) detail = msg;
      else if (Array.isArray(msg) && msg[0]) detail = String(msg[0]);
    } catch {
      /* ignore */
    }
    throw new Error(detail);
  }
}

export async function fetchCollectionPreview(id: string) {
  const res = await fetch(
    `${getApiUrl()}/admin/collections/${encodeURIComponent(id)}/preview`,
    { cache: "no-store", ...STAFF_CREDS },
  );
  if (res.status === 401 || res.status === 403) {
    const err = new Error("UNAUTHORIZED") as Error & { status: number };
    err.status = res.status;
    try {
      const body = (await res.json()) as { message?: string | string[] };
      const msg = body?.message;
      if (typeof msg === "string" && msg.trim()) err.message = msg;
    } catch {
      /* keep UNAUTHORIZED */
    }
    throw err;
  }
  if (!res.ok) throw new Error(`Preview failed (${res.status})`);
  return res.json();
}

/** Cognito password login against the staff user pool (same as console). */
export async function staffCognitoPasswordLogin(
  email: string,
  password: string,
): Promise<{ idToken: string; refreshToken?: string }> {
  const { CognitoIdentityProviderClient, InitiateAuthCommand } = await import(
    "@aws-sdk/client-cognito-identity-provider"
  );
  const { region, staffClientId: clientId } = getCognitoConfig();
  if (!clientId) {
    throw new Error("Staff Cognito client is not configured on the storefront");
  }
  const client = new CognitoIdentityProviderClient({ region });
  const out = await client.send(
    new InitiateAuthCommand({
      AuthFlow: "USER_PASSWORD_AUTH",
      ClientId: clientId,
      AuthParameters: {
        USERNAME: email.trim(),
        PASSWORD: password,
      },
    }),
  );
  const idToken = out.AuthenticationResult?.IdToken;
  const refreshToken = out.AuthenticationResult?.RefreshToken;
  if (!idToken) {
    throw new Error(
      out.ChallengeName
        ? `Login challenge: ${out.ChallengeName}`
        : "Staff login failed",
    );
  }
  return { idToken, refreshToken };
}
