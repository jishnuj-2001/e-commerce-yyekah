import * as cdk from "aws-cdk-lib";
import * as cognito from "aws-cdk-lib/aws-cognito";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as logs from "aws-cdk-lib/aws-logs";
import * as secretsmanager from "aws-cdk-lib/aws-secretsmanager";
import { Construct } from "constructs";
import * as path from "path";

export interface AuthStackProps extends cdk.StackProps {
  envName: string;
  storefrontCallbackUrls: string[];
  consoleCallbackUrls: string[];
  /** From address for shopper OTP via Brevo. */
  customerPoolEmailFrom?: string;
  /** Nest API origin so CreateAuthChallenge can log real OTP sends. */
  apiBaseUrl?: string;
}

export class AuthStack extends cdk.Stack {
  readonly staffUserPool: cognito.UserPool;
  readonly customerUserPool: cognito.UserPool;
  readonly consoleClient: cognito.UserPoolClient;
  readonly storefrontClient: cognito.UserPoolClient;
  readonly brevoSecret: secretsmanager.Secret;

  constructor(scope: Construct, id: string, props: AuthStackProps) {
    super(scope, id, props);

    const removalPolicy =
      props.envName === "prod"
        ? cdk.RemovalPolicy.RETAIN
        : cdk.RemovalPolicy.DESTROY;

    this.staffUserPool = new cognito.UserPool(this, "StaffUserPool", {
      userPoolName: `yyekah-staff-${props.envName}`,
      selfSignUpEnabled: false,
      signInAliases: { email: true },
      autoVerify: { email: true },
      standardAttributes: {
        email: { required: true, mutable: true },
        fullname: { required: false, mutable: true },
      },
      passwordPolicy: {
        minLength: 8,
        requireLowercase: true,
        requireUppercase: true,
        requireDigits: true,
        requireSymbols: false,
      },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      featurePlan: cognito.FeaturePlan.LITE,
      removalPolicy,
    });

    const staffGroups = ["OWNER", "ADMIN", "OPS", "VIEWER"] as const;
    for (const groupName of staffGroups) {
      new cognito.CfnUserPoolGroup(this, `StaffGroup${groupName}`, {
        userPoolId: this.staffUserPool.userPoolId,
        groupName,
        description: `YYEKAH staff ${groupName}`,
      });
    }

    this.consoleClient = this.staffUserPool.addClient("ConsoleClient", {
      userPoolClientName: `yyekah-console-${props.envName}`,
      authFlows: {
        userSrp: true,
        userPassword: true,
      },
      oAuth: {
        flows: { authorizationCodeGrant: true },
        scopes: [
          cognito.OAuthScope.OPENID,
          cognito.OAuthScope.EMAIL,
          cognito.OAuthScope.PROFILE,
        ],
        callbackUrls: props.consoleCallbackUrls,
        logoutUrls: props.consoleCallbackUrls,
      },
      generateSecret: false,
    });

    const staffDomain = this.staffUserPool.addDomain("StaffDomain", {
      cognitoDomain: {
        domainPrefix: `yyekah-staff-${props.envName}-${this.account.slice(-6)}`,
      },
    });

    const customerEmailFrom =
      props.customerPoolEmailFrom?.trim() || "hello@yyekah.com";
    const authLogGroup = (
      id: string,
      functionName: string,
      logicalId: string,
    ) => {
      const group = new logs.LogGroup(this, id, {
        logGroupName: `/aws/lambda/${functionName}`,
        retention: logs.RetentionDays.ONE_WEEK,
        removalPolicy: cdk.RemovalPolicy.RETAIN,
      });
      (group.node.defaultChild as logs.CfnLogGroup).overrideLogicalId(
        logicalId,
      );
      return group;
    };

    this.brevoSecret = new secretsmanager.Secret(this, "BrevoConfig", {
      secretName: `yyekah/${props.envName}/brevo`,
      description:
        "JSON: apiKey (Brevo REST API key, xkeysib-; not SMTP xsmtpsib-)",
      secretObjectValue: {
        apiKey: cdk.SecretValue.unsafePlainText("replace-me"),
      },
    });

    const customerPreSignUpName = `yyekah-customer-pre-signup-${props.envName}`;
    const customerPreSignUp = new lambda.Function(this, "CustomerPreSignUp", {
      functionName: customerPreSignUpName,
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: "index.handler",
      logGroup: authLogGroup(
        "CustomerPreSignUpLogs",
        customerPreSignUpName,
        "CustomerPreSignUpLogGroup3A0D947B",
      ),
      description:
        "Auto-confirm storefront shoppers — email OTP is the verification step",
      code: lambda.Code.fromInline(
        `exports.handler = async (event) => {
  event.response.autoConfirmUser = true;
  event.response.autoVerifyEmail = true;
  return event;
};`,
      ),
    });

    const otpLambdaCode = lambda.Code.fromAsset(
      path.join(__dirname, "../lambda/customer-otp"),
    );
    const otpEnv: Record<string, string> = {
      FROM_EMAIL: customerEmailFrom,
      LOGO_URL: "https://d3dkk5ij56181z.cloudfront.net/brand/logo-ink.png",
      BREVO_SECRET_ARN: this.brevoSecret.secretArn,
    };
    if (props.apiBaseUrl?.trim()) {
      otpEnv.API_BASE_URL = props.apiBaseUrl.trim().replace(/\/$/, "");
    }

    const defineAuthChallengeName = `yyekah-customer-define-auth-${props.envName}`;
    const defineAuthChallenge = new lambda.Function(
      this,
      "CustomerDefineAuthChallenge",
      {
        functionName: defineAuthChallengeName,
        runtime: lambda.Runtime.NODEJS_22_X,
        handler: "define-auth-challenge.handler",
        logGroup: authLogGroup(
          "CustomerDefineAuthChallengeLogs",
          defineAuthChallengeName,
          "CustomerDefineAuthChallengeLogGroup1FA3B055",
        ),
        code: otpLambdaCode,
        timeout: cdk.Duration.seconds(10),
        description: "CUSTOM_CHALLENGE flow for 6-digit shopper OTP",
      },
    );

    const createAuthChallengeName = `yyekah-customer-create-auth-${props.envName}`;
    const createAuthChallenge = new lambda.Function(
      this,
      "CustomerCreateAuthChallenge",
      {
        functionName: createAuthChallengeName,
        runtime: lambda.Runtime.NODEJS_22_X,
        handler: "create-auth-challenge.handler",
        logGroup: authLogGroup(
          "CustomerCreateAuthChallengeLogs",
          createAuthChallengeName,
          "CustomerCreateAuthChallengeLogGroup0B3A79A1",
        ),
        code: otpLambdaCode,
        timeout: cdk.Duration.seconds(20),
        environment: otpEnv,
        description: "Generate 6-digit OTP and send via Brevo",
      },
    );
    this.brevoSecret.grantRead(createAuthChallenge);

    const verifyAuthChallengeName = `yyekah-customer-verify-auth-${props.envName}`;
    const verifyAuthChallenge = new lambda.Function(
      this,
      "CustomerVerifyAuthChallenge",
      {
        functionName: verifyAuthChallengeName,
        runtime: lambda.Runtime.NODEJS_22_X,
        handler: "verify-auth-challenge.handler",
        logGroup: authLogGroup(
          "CustomerVerifyAuthChallengeLogs",
          verifyAuthChallengeName,
          "CustomerVerifyAuthChallengeLogGroupC0573479",
        ),
        code: otpLambdaCode,
        timeout: cdk.Duration.seconds(10),
        description: "Verify 6-digit shopper OTP answer",
      },
    );

    this.customerUserPool = new cognito.UserPool(this, "CustomerUserPool", {
      userPoolName: `yyekah-customers-${props.envName}`,
      selfSignUpEnabled: true,
      signInAliases: { email: true },
      autoVerify: { email: true },
      standardAttributes: {
        email: { required: true, mutable: true },
        fullname: { required: false, mutable: true },
      },
      passwordPolicy: {
        minLength: 8,
        requireLowercase: true,
        requireUppercase: true,
        requireDigits: true,
        requireSymbols: false,
      },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      featurePlan: cognito.FeaturePlan.ESSENTIALS,
      // Passwordless shop login uses CUSTOM_AUTH + Brevo only.
      // Do not enable Cognito emailOtp — that sends via SES.
      signInPolicy: {
        allowedFirstAuthFactors: {
          password: true,
        },
      },
      lambdaTriggers: {
        preSignUp: customerPreSignUp,
        defineAuthChallenge,
        createAuthChallenge,
        verifyAuthChallengeResponse: verifyAuthChallenge,
      },
      removalPolicy,
    });

    this.storefrontClient = this.customerUserPool.addClient(
      "StorefrontClient",
      {
        userPoolClientName: `yyekah-storefront-${props.envName}`,
        authFlows: {
          user: true,
          custom: true,
          userSrp: true,
          userPassword: true,
        },
        oAuth: {
          flows: { authorizationCodeGrant: true },
          scopes: [
            cognito.OAuthScope.OPENID,
            cognito.OAuthScope.EMAIL,
            cognito.OAuthScope.PROFILE,
          ],
          callbackUrls: props.storefrontCallbackUrls,
          logoutUrls: props.storefrontCallbackUrls,
        },
        generateSecret: false,
      },
    );

    const customerDomain = this.customerUserPool.addDomain("CustomerDomain", {
      cognitoDomain: {
        domainPrefix: `yyekah-shop-${props.envName}-${this.account.slice(-6)}`,
      },
    });

    new cdk.CfnOutput(this, "StaffUserPoolId", {
      value: this.staffUserPool.userPoolId,
    });
    new cdk.CfnOutput(this, "CustomerUserPoolId", {
      value: this.customerUserPool.userPoolId,
    });
    new cdk.CfnOutput(this, "StaffUserPoolProviderUrl", {
      value: this.staffUserPool.userPoolProviderUrl,
    });
    new cdk.CfnOutput(this, "CustomerUserPoolProviderUrl", {
      value: this.customerUserPool.userPoolProviderUrl,
    });
    new cdk.CfnOutput(this, "StaffUserPoolDomain", {
      value: staffDomain.domainName,
    });
    new cdk.CfnOutput(this, "CustomerUserPoolDomain", {
      value: customerDomain.domainName,
    });
    new cdk.CfnOutput(this, "ConsoleClientId", {
      value: this.consoleClient.userPoolClientId,
    });
    new cdk.CfnOutput(this, "StorefrontClientId", {
      value: this.storefrontClient.userPoolClientId,
    });
    // Legacy output name for scripts that expect UserPoolId = staff pool
    new cdk.CfnOutput(this, "UserPoolId", {
      value: this.staffUserPool.userPoolId,
    });
  }
}
