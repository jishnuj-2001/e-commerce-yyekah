import {
  CognitoIdentityProviderClient,
  InitiateAuthCommand,
  RespondToAuthChallengeCommand,
  SignUpCommand,
} from "@aws-sdk/client-cognito-identity-provider";

function cognitoConfig() {
  const region =
    process.env.NEXT_PUBLIC_COGNITO_REGION ||
    process.env.NEXT_PUBLIC_AWS_REGION ||
    "ap-south-1";
  const userPoolId =
    process.env.NEXT_PUBLIC_COGNITO_CUSTOMER_POOL_ID ||
    process.env.NEXT_PUBLIC_COGNITO_USER_POOL_ID ||
    "";
  const clientId =
    process.env.NEXT_PUBLIC_COGNITO_CLIENT_ID ||
    process.env.NEXT_PUBLIC_COGNITO_CLIENT_ID_STOREFRONT ||
    "";
  return { region, userPoolId, clientId };
}

/** Shopper Cognito custom-auth OTP (SES branded) — 4 digits. */
export const COGNITO_EMAIL_OTP_LEN = 4;
export const TEST_OTP_LEN = 6;

export function isStorefrontTestAuthMode(): boolean {
  const api = (process.env.NEXT_PUBLIC_API_URL || "").toLowerCase();
  const prodHost =
    /(?:^|\/\/)api\.yyekah\.com/.test(api) &&
    !/api\.(dev|qa|staging)\./.test(api);
  if (!prodHost) return true;
  const raw = (
    process.env.NEXT_PUBLIC_STOREFRONT_TEST_AUTH ?? "false"
  )
    .trim()
    .toLowerCase();
  return raw === "true" || raw === "1" || raw === "yes";
}

function cognitoErrorName(err: unknown): string {
  if (!err || typeof err !== "object") return "";
  const e = err as { name?: string; __type?: string };
  return e.name || e.__type || "";
}

/** Pool requires a password on SignUp even for passwordless sign-in — user never sees it. */
function randomPoolPassword(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  const base = Array.from(bytes, (b) => (b % 26) + 97)
    .map((c) => String.fromCharCode(c))
    .join("");
  return `${base}A1!`;
}

async function signUpCustomer(
  client: CognitoIdentityProviderClient,
  clientId: string,
  email: string,
): Promise<void> {
  try {
    await client.send(
      new SignUpCommand({
        ClientId: clientId,
        Username: email,
        Password: randomPoolPassword(),
        UserAttributes: [{ Name: "email", Value: email }],
      }),
    );
  } catch (err) {
    const name = cognitoErrorName(err);
    if (name === "UsernameExistsException" || name === "AliasExistsException") {
      return;
    }
    throw err;
  }
}

async function initiateCustomOtpChallenge(
  client: CognitoIdentityProviderClient,
  clientId: string,
  username: string,
): Promise<{ session: string }> {
  const res = await client.send(
    new InitiateAuthCommand({
      AuthFlow: "CUSTOM_AUTH",
      ClientId: clientId,
      AuthParameters: {
        USERNAME: username,
      },
    }),
  );

  if (res.ChallengeName === "CUSTOM_CHALLENGE" && res.Session) {
    return { session: res.Session };
  }

  throw new Error(
    res.ChallengeName
      ? `Unexpected Cognito challenge: ${res.ChallengeName}`
      : "Cognito email OTP failed",
  );
}

export async function startCognitoEmailOtp(email: string): Promise<{
  session: string;
}> {
  const { region, clientId } = cognitoConfig();
  if (!clientId) {
    throw new Error(
      "Cognito not configured (NEXT_PUBLIC_COGNITO_CLIENT_ID / CUSTOMER_POOL_ID)",
    );
  }
  const client = new CognitoIdentityProviderClient({ region });
  const username = email.trim().toLowerCase();

  try {
    return await initiateCustomOtpChallenge(client, clientId, username);
  } catch (err) {
    const name = cognitoErrorName(err);
    if (name === "UserNotFoundException") {
      await signUpCustomer(client, clientId, username);
      return await initiateCustomOtpChallenge(client, clientId, username);
    }
    if (name === "UserNotConfirmedException") {
      throw new Error(
        "Account pending confirmation — delete this user in Cognito console and try again, or redeploy with latest CDK (auto-confirm).",
      );
    }
    throw err;
  }
}

export async function verifyCognitoEmailOtp(
  email: string,
  code: string,
  session: string,
): Promise<{ idToken: string; refreshToken?: string }> {
  const { region, clientId } = cognitoConfig();
  if (!clientId) {
    throw new Error("Cognito not configured");
  }
  const client = new CognitoIdentityProviderClient({ region });
  const username = email.trim().toLowerCase();

  const res = await client.send(
    new RespondToAuthChallengeCommand({
      ClientId: clientId,
      ChallengeName: "CUSTOM_CHALLENGE",
      Session: session,
      ChallengeResponses: {
        USERNAME: username,
        ANSWER: code.trim(),
      },
    }),
  );

  const idToken = res.AuthenticationResult?.IdToken;
  if (!idToken) {
    throw new Error(
      res.ChallengeName
        ? `Cognito challenge required: ${res.ChallengeName}`
        : "Cognito sign-in failed",
    );
  }
  return {
    idToken,
    refreshToken: res.AuthenticationResult?.RefreshToken,
  };
}
