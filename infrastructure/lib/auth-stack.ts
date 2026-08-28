import * as cdk from 'aws-cdk-lib';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { Construct } from 'constructs';

export interface AuthStackProps extends cdk.StackProps {
  envName: string;
  storefrontCallbackUrls: string[];
  consoleCallbackUrls: string[];
  /** SES-verified From for customer pool OTP email (sandbox: personal Gmail). */
  customerPoolEmailFrom?: string;
}

export class AuthStack extends cdk.Stack {
  readonly staffUserPool: cognito.UserPool;
  readonly customerUserPool: cognito.UserPool;
  readonly consoleClient: cognito.UserPoolClient;
  readonly storefrontClient: cognito.UserPoolClient;

  constructor(scope: Construct, id: string, props: AuthStackProps) {
    super(scope, id, props);

    const removalPolicy =
      props.envName === 'prod'
        ? cdk.RemovalPolicy.RETAIN
        : cdk.RemovalPolicy.DESTROY;

    this.staffUserPool = new cognito.UserPool(this, 'StaffUserPool', {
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

    const staffGroups = ['OWNER', 'ADMIN', 'OPS', 'VIEWER'] as const;
    for (const groupName of staffGroups) {
      new cognito.CfnUserPoolGroup(this, `StaffGroup${groupName}`, {
        userPoolId: this.staffUserPool.userPoolId,
        groupName,
        description: `YYEKAH staff ${groupName}`,
      });
    }

    this.consoleClient = this.staffUserPool.addClient('ConsoleClient', {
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

    const staffDomain = this.staffUserPool.addDomain('StaffDomain', {
      cognitoDomain: {
        domainPrefix: `yyekah-staff-${props.envName}-${this.account.slice(-6)}`,
      },
    });

    const customerEmailFrom =
      props.customerPoolEmailFrom?.trim() || 'hello@yyekah.com';

    const customerPreSignUp = new lambda.Function(this, 'CustomerPreSignUp', {
      functionName: `yyekah-customer-pre-signup-${props.envName}`,
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: 'index.handler',
      description:
        'Auto-confirm storefront shoppers — email OTP is the verification step',
      code: lambda.Code.fromInline(
        `exports.handler = async (event) => {
  event.response.autoConfirmUser = true;
  event.response.autoVerifyEmail = true;
  return event;
};`,
      ),
    });

    this.customerUserPool = new cognito.UserPool(this, 'CustomerUserPool', {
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
      signInPolicy: {
        allowedFirstAuthFactors: {
          password: true,
          emailOtp: true,
        },
      },
      email: cognito.UserPoolEmail.withSES({
        fromEmail: customerEmailFrom,
        fromName: 'YYEKAH',
      }),
      removalPolicy,
    });

    this.customerUserPool.addTrigger(
      cognito.UserPoolOperation.PRE_SIGN_UP,
      customerPreSignUp,
    );

    this.storefrontClient = this.customerUserPool.addClient('StorefrontClient', {
      userPoolClientName: `yyekah-storefront-${props.envName}`,
      authFlows: {
        user: true,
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
    });

    const customerDomain = this.customerUserPool.addDomain('CustomerDomain', {
      cognitoDomain: {
        domainPrefix: `yyekah-shop-${props.envName}-${this.account.slice(-6)}`,
      },
    });

    new cdk.CfnOutput(this, 'StaffUserPoolId', {
      value: this.staffUserPool.userPoolId,
    });
    new cdk.CfnOutput(this, 'CustomerUserPoolId', {
      value: this.customerUserPool.userPoolId,
    });
    new cdk.CfnOutput(this, 'StaffUserPoolProviderUrl', {
      value: this.staffUserPool.userPoolProviderUrl,
    });
    new cdk.CfnOutput(this, 'CustomerUserPoolProviderUrl', {
      value: this.customerUserPool.userPoolProviderUrl,
    });
    new cdk.CfnOutput(this, 'StaffUserPoolDomain', {
      value: staffDomain.domainName,
    });
    new cdk.CfnOutput(this, 'CustomerUserPoolDomain', {
      value: customerDomain.domainName,
    });
    new cdk.CfnOutput(this, 'ConsoleClientId', {
      value: this.consoleClient.userPoolClientId,
    });
    new cdk.CfnOutput(this, 'StorefrontClientId', {
      value: this.storefrontClient.userPoolClientId,
    });
    // Legacy output name for scripts that expect UserPoolId = staff pool
    new cdk.CfnOutput(this, 'UserPoolId', {
      value: this.staffUserPool.userPoolId,
    });
  }
}
