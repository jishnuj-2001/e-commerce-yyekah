import {
  CognitoIdentityProviderClient,
  InitiateAuthCommand,
  RespondToAuthChallengeCommand,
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

export function isStorefrontTestAuthMode(): boolean {
  const raw = (
    process.env.NEXT_PUBLIC_STOREFRONT_TEST_AUTH ?? "true"
  ).trim().toLowerCase();
  return raw === "true" || raw === "1" || raw === "yes";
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
