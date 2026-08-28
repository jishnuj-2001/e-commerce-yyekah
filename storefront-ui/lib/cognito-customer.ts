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

export const COGNITO_EMAIL_OTP_LEN = 8;
export const TEST_OTP_LEN = 6;

export function isStorefrontTestAuthMode(): boolean {
  const raw = (
    process.env.NEXT_PUBLIC_STOREFRONT_TEST_AUTH ?? "true"
  ).trim().toLowerCase();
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

async function initiateEmailOtpChallenge(
  client: CognitoIdentityProviderClient,
  clientId: string,
  username: string,
): Promise<{ session: string }> {
  const res = await client.send(
    new InitiateAuthCommand({
      AuthFlow: "USER_AUTH",
      ClientId: clientId,
      AuthParameters: {
        USERNAME: username,
        PREFERRED_CHALLENGE: "EMAIL_OTP",
      },
    }),
  );

  if (res.ChallengeName === "EMAIL_OTP" && res.Session) {
    return { session: res.Session };
  }

  if (res.ChallengeName === "SELECT_CHALLENGE" && res.Session) {
    const pick = await client.send(
      new RespondToAuthChallengeCommand({
        ClientId: clientId,
        ChallengeName: "SELECT_CHALLENGE",
        Session: res.Session,
        ChallengeResponses: {
          USERNAME: username,
          ANSWER: "EMAIL_OTP",
        },
      }),
    );
    if (pick.ChallengeName === "EMAIL_OTP" && pick.Session) {
      return { session: pick.Session };
    }
    throw new Error(
      pick.ChallengeName
        ? `Unexpected Cognito challenge: ${pick.ChallengeName}`
        : "Cognito email OTP failed",
    );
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
    return await initiateEmailOtpChallenge(client, clientId, username);
  } catch (err) {
    const name = cognitoErrorName(err);
    if (name === "UserNotFoundException") {
      await signUpCustomer(client, clientId, username);
      return await initiateEmailOtpChallenge(client, clientId, username);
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
      ChallengeName: "EMAIL_OTP",
      Session: session,
      ChallengeResponses: {
        USERNAME: username,
        EMAIL_OTP_CODE: code.trim(),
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
