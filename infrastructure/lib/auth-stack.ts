import * as cdk from 'aws-cdk-lib';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import { Construct } from 'constructs';

export interface AuthStackProps extends cdk.StackProps {
  envName: string;
  storefrontCallbackUrls: string[];
  consoleCallbackUrls: string[];
}

export class AuthStack extends cdk.Stack {
  readonly userPool: cognito.UserPool;
  readonly storefrontClient: cognito.UserPoolClient;
  readonly consoleClient: cognito.UserPoolClient;

  constructor(scope: Construct, id: string, props: AuthStackProps) {
    super(scope, id, props);

    this.userPool = new cognito.UserPool(this, 'UserPool', {
      userPoolName: `yyekah-${props.envName}`,
      selfSignUpEnabled: true,
      signInAliases: { email: true, phone: true },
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
      removalPolicy:
        props.envName === 'prod'
          ? cdk.RemovalPolicy.RETAIN
          : cdk.RemovalPolicy.DESTROY,
    });

    const groups = ['OWNER', 'ADMIN', 'OPS', 'VIEWER', 'customer'] as const;
    for (const groupName of groups) {
      new cognito.CfnUserPoolGroup(this, `Group${groupName}`, {
        userPoolId: this.userPool.userPoolId,
        groupName,
        description: `YYEKAH ${groupName}`,
      });
    }

    this.storefrontClient = this.userPool.addClient('StorefrontClient', {
      userPoolClientName: `yyekah-storefront-${props.envName}`,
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
        callbackUrls: props.storefrontCallbackUrls,
        logoutUrls: props.storefrontCallbackUrls,
      },
      generateSecret: false,
    });

    this.consoleClient = this.userPool.addClient('ConsoleClient', {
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

    const domain = this.userPool.addDomain('Domain', {
      cognitoDomain: {
        domainPrefix: `yyekah-${props.envName}-${this.account.slice(-6)}`,
      },
    });

    new cdk.CfnOutput(this, 'UserPoolId', {
      value: this.userPool.userPoolId,
    });
    new cdk.CfnOutput(this, 'UserPoolProviderUrl', {
      value: this.userPool.userPoolProviderUrl,
    });
    new cdk.CfnOutput(this, 'UserPoolDomain', {
      value: domain.domainName,
    });
    new cdk.CfnOutput(this, 'StorefrontClientId', {
      value: this.storefrontClient.userPoolClientId,
    });
    new cdk.CfnOutput(this, 'ConsoleClientId', {
      value: this.consoleClient.userPoolClientId,
    });
  }
}
