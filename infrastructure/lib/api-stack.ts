import * as cdk from 'aws-cdk-lib';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as ecr from 'aws-cdk-lib/aws-ecr';
import * as ecs from 'aws-cdk-lib/aws-ecs';
import * as elbv2 from 'aws-cdk-lib/aws-elasticloadbalancingv2';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import { Construct } from 'constructs';

export interface ApiStackProps extends cdk.StackProps {
  envName: string;
  userPool: cognito.UserPool;
  storefrontClientId: string;
  consoleClientId: string;
  mediaBucket: s3.IBucket;
  mediaDistributionDomain: string;
  /** Extra browser origins allowed by CORS (CloudFront UI URLs). */
  extraCorsOrigins?: string[];
}

/**
 * Nest API on ECS Fargate behind ALB, exposed to browsers via CloudFront (HTTPS).
 * Image must be pushed to ECR before the service becomes healthy.
 */
export class ApiStack extends cdk.Stack {
  readonly apiUrl: string;
  readonly repository: ecr.Repository;

  constructor(scope: Construct, id: string, props: ApiStackProps) {
    super(scope, id, props);

    const neonSecret = new secretsmanager.Secret(this, 'NeonDatabaseUrl', {
      secretName: `yyekah/${props.envName}/neon-database-url`,
      description:
        'Replace with real Neon DATABASE_URL. Plain string secret value.',
    });

    const customerJwtSecret = new secretsmanager.Secret(this, 'CustomerJwt', {
      secretName: `yyekah/${props.envName}/customer-jwt`,
      description: 'Customer JWT signing secret (auto-generated).',
      generateSecretString: {
        excludePunctuation: true,
        passwordLength: 48,
      },
    });

    const razorpaySecret = new secretsmanager.Secret(this, 'RazorpayConfig', {
      secretName: `yyekah/${props.envName}/razorpay`,
      description:
        'JSON: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET',
      secretObjectValue: {
        RAZORPAY_KEY_ID: cdk.SecretValue.unsafePlainText('replace-me'),
        RAZORPAY_KEY_SECRET: cdk.SecretValue.unsafePlainText('replace-me'),
        RAZORPAY_WEBHOOK_SECRET: cdk.SecretValue.unsafePlainText('replace-me'),
      },
    });

    const resendSecret = new secretsmanager.Secret(this, 'ResendConfig', {
      secretName: `yyekah/${props.envName}/resend`,
      description:
        'JSON: RESEND_API_KEY (Free tier OK for Pilot). Leave replace-me to keep email mock.',
      secretObjectValue: {
        RESEND_API_KEY: cdk.SecretValue.unsafePlainText('replace-me'),
      },
    });

    const delhiverySecret = new secretsmanager.Secret(this, 'DelhiveryConfig', {
      secretName: `yyekah/${props.envName}/delhivery`,
      description:
        'JSON: DELHIVERY_API_TOKEN. Staging TEST token for non-prod; live token for prod.',
      secretObjectValue: {
        DELHIVERY_API_TOKEN: cdk.SecretValue.unsafePlainText('replace-me'),
      },
    });

    const msg91Secret = new secretsmanager.Secret(this, 'Msg91Config', {
      secretName: `yyekah/${props.envName}/msg91`,
      description:
        'JSON: MSG91_AUTH_KEY, MSG91_OTP_TEMPLATE_ID (recommended), MSG91_WIDGET_ID (fallback)',
      secretObjectValue: {
        MSG91_AUTH_KEY: cdk.SecretValue.unsafePlainText('replace-me'),
        MSG91_OTP_TEMPLATE_ID: cdk.SecretValue.unsafePlainText(''),
        MSG91_WIDGET_ID: cdk.SecretValue.unsafePlainText(''),
      },
    });

    const isProd = props.envName === 'prod';
    const delhiveryEnv: Record<string, string> = isProd
      ? {
          SHIPPING_PROVIDER: 'delhivery',
          DELHIVERY_BASE_URL: 'https://track.delhivery.com',
          DELHIVERY_AUTO_CREATE_WAREHOUSE: 'false',
          DELHIVERY_SIM_PICKUP: 'false',
          DELHIVERY_SIM_AFTER_PICKUP: 'false',
        }
      : {
          SHIPPING_PROVIDER: 'delhivery',
          DELHIVERY_BASE_URL: 'https://staging-express.delhivery.com',
          DELHIVERY_CLIENT: 'bba663-JISHNUJ-do-B2C',
          DELHIVERY_PICKUP_NAME: 'bba663-JISHNUJ-do-B2C',
          DELHIVERY_AUTO_CREATE_WAREHOUSE: 'false',
          DELHIVERY_SIM_PICKUP: 'true',
          DELHIVERY_SIM_AFTER_PICKUP: 'true',
        };

    const otpEnv: Record<string, string> = isProd
      ? { TEST_OTP: 'false' }
      : { TEST_OTP: 'true', OTP_DEV_CODE: '123456' };

    const emailLogoUrl =
      'https://d3dkk5ij56181z.cloudfront.net/brand/logo-ink.png';

    this.repository = new ecr.Repository(this, 'ApiRepository', {
      repositoryName: `yyekah-api-${props.envName}`,
      imageScanOnPush: true,
      removalPolicy:
        props.envName === 'prod'
          ? cdk.RemovalPolicy.RETAIN
          : cdk.RemovalPolicy.DESTROY,
      emptyOnDelete: props.envName !== 'prod',
    });

    const vpc = new ec2.Vpc(this, 'ApiVpc', {
      maxAzs: 2,
      natGateways: 0,
      subnetConfiguration: [
        {
          name: 'Public',
          subnetType: ec2.SubnetType.PUBLIC,
          cidrMask: 24,
        },
      ],
    });

    const cluster = new ecs.Cluster(this, 'ApiCluster', {
      vpc,
      clusterName: `yyekah-api-${props.envName}`,
    });

    const taskRole = new iam.Role(this, 'ApiTaskRole', {
      assumedBy: new iam.ServicePrincipal('ecs-tasks.amazonaws.com'),
    });
    props.mediaBucket.grantReadWrite(taskRole);
    neonSecret.grantRead(taskRole);
    customerJwtSecret.grantRead(taskRole);
    razorpaySecret.grantRead(taskRole);
    resendSecret.grantRead(taskRole);
    delhiverySecret.grantRead(taskRole);
    msg91Secret.grantRead(taskRole);

    const executionRole = new iam.Role(this, 'ApiExecutionRole', {
      assumedBy: new iam.ServicePrincipal('ecs-tasks.amazonaws.com'),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName(
          'service-role/AmazonECSTaskExecutionRolePolicy',
        ),
      ],
    });
    neonSecret.grantRead(executionRole);
    customerJwtSecret.grantRead(executionRole);
    razorpaySecret.grantRead(executionRole);
    resendSecret.grantRead(executionRole);
    delhiverySecret.grantRead(executionRole);
    msg91Secret.grantRead(executionRole);

    const logGroup = new logs.LogGroup(this, 'ApiLogs', {
      logGroupName: `/yyekah/${props.envName}/api`,
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const corsOrigins = [
      'http://localhost:3000',
      'http://localhost:3001',
      ...(props.extraCorsOrigins ?? []),
    ].join(',');

    const taskDef = new ecs.FargateTaskDefinition(this, 'ApiTask', {
      memoryLimitMiB: 512,
      cpu: 256,
      taskRole,
      executionRole,
    });

    const container = taskDef.addContainer('api', {
      // Placeholder until first push; deploy script tags :latest
      image: ecs.ContainerImage.fromEcrRepository(this.repository, 'latest'),
      logging: ecs.LogDrivers.awsLogs({
        streamPrefix: 'api',
        logGroup,
      }),
      environment: {
        PORT: '4000',
        NODE_ENV: 'production',
        CORS_ORIGINS: corsOrigins,
        AUTH_DISABLED: 'false',
        PAYMENTS_DISABLED: 'false',
        COGNITO_REGION: this.region,
        COGNITO_USER_POOL_ID: props.userPool.userPoolId,
        COGNITO_CLIENT_ID_STOREFRONT: props.storefrontClientId,
        COGNITO_CLIENT_ID_CONSOLE: props.consoleClientId,
        AWS_REGION: this.region,
        MEDIA_BUCKET: props.mediaBucket.bucketName,
        MEDIA_CDN_DOMAIN: props.mediaDistributionDomain,
        CUSTOMER_JWT_ACCESS_TTL: '1h',
        CUSTOMER_JWT_REFRESH_TTL: '90d',
        // Storefront/console CloudFront hosts ≠ API host → need SameSite=None
        COOKIE_SAMESITE: 'none',
        EMAIL_FROM: 'YYEKAH <onboarding@resend.dev>',
        EMAIL_LOGO_URL: emailLogoUrl,
        ...delhiveryEnv,
        ...otpEnv,
      },
      secrets: {
        DATABASE_URL: ecs.Secret.fromSecretsManager(neonSecret),
        CUSTOMER_JWT_SECRET: ecs.Secret.fromSecretsManager(customerJwtSecret),
        RAZORPAY_KEY_ID: ecs.Secret.fromSecretsManager(
          razorpaySecret,
          'RAZORPAY_KEY_ID',
        ),
        RAZORPAY_KEY_SECRET: ecs.Secret.fromSecretsManager(
          razorpaySecret,
          'RAZORPAY_KEY_SECRET',
        ),
        RAZORPAY_WEBHOOK_SECRET: ecs.Secret.fromSecretsManager(
          razorpaySecret,
          'RAZORPAY_WEBHOOK_SECRET',
        ),
        RESEND_API_KEY: ecs.Secret.fromSecretsManager(
          resendSecret,
          'RESEND_API_KEY',
        ),
        DELHIVERY_API_TOKEN: ecs.Secret.fromSecretsManager(
          delhiverySecret,
          'DELHIVERY_API_TOKEN',
        ),
        MSG91_AUTH_KEY: ecs.Secret.fromSecretsManager(
          msg91Secret,
          'MSG91_AUTH_KEY',
        ),
        MSG91_OTP_TEMPLATE_ID: ecs.Secret.fromSecretsManager(
          msg91Secret,
          'MSG91_OTP_TEMPLATE_ID',
        ),
        MSG91_WIDGET_ID: ecs.Secret.fromSecretsManager(
          msg91Secret,
          'MSG91_WIDGET_ID',
        ),
      },
      healthCheck: {
        command: [
          'CMD-SHELL',
          'wget -qO- http://localhost:4000/api/health || exit 1',
        ],
        interval: cdk.Duration.seconds(30),
        timeout: cdk.Duration.seconds(5),
        retries: 3,
        startPeriod: cdk.Duration.seconds(60),
      },
    });
    container.addPortMappings({ containerPort: 4000 });

    const svcSg = new ec2.SecurityGroup(this, 'ApiServiceSg', {
      vpc,
      allowAllOutbound: true,
      description: 'YYEKAH API tasks',
    });
    const albSg = new ec2.SecurityGroup(this, 'ApiAlbSg', {
      vpc,
      allowAllOutbound: true,
      description: 'YYEKAH API ALB',
    });
    albSg.addIngressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(80), 'HTTP');
    svcSg.addIngressRule(albSg, ec2.Port.tcp(4000), 'ALB to API');

    const service = new ecs.FargateService(this, 'ApiService', {
      cluster,
      taskDefinition: taskDef,
      desiredCount: 1,
      assignPublicIp: true,
      securityGroups: [svcSg],
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
      // Allow first deploy before/while image is pushed; avoid CFN rollback loops
      minHealthyPercent: 0,
      maxHealthyPercent: 200,
    });

    const alb = new elbv2.ApplicationLoadBalancer(this, 'ApiAlb', {
      vpc,
      internetFacing: true,
      securityGroup: albSg,
    });
    const listener = alb.addListener('Http', { port: 80, open: true });
    listener.addTargets('ApiTargets', {
      port: 4000,
      protocol: elbv2.ApplicationProtocol.HTTP,
      targets: [service],
      healthCheck: {
        path: '/api/health',
        healthyHttpCodes: '200',
        interval: cdk.Duration.seconds(30),
      },
      deregistrationDelay: cdk.Duration.seconds(15),
    });

    const apiCdn = new cloudfront.Distribution(this, 'ApiCdn', {
      comment: `yyekah-api-${props.envName}`,
      defaultBehavior: {
        origin: new origins.LoadBalancerV2Origin(alb, {
          protocolPolicy: cloudfront.OriginProtocolPolicy.HTTP_ONLY,
        }),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
        cachedMethods: cloudfront.CachedMethods.CACHE_GET_HEAD_OPTIONS,
        cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
        originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER,
      },
    });

    this.apiUrl = `https://${apiCdn.distributionDomainName}`;

    new cdk.CfnOutput(this, 'NeonSecretName', {
      value: neonSecret.secretName,
    });
    new cdk.CfnOutput(this, 'RazorpaySecretName', {
      value: razorpaySecret.secretName,
    });
    new cdk.CfnOutput(this, 'DelhiverySecretName', {
      value: delhiverySecret.secretName,
    });
    new cdk.CfnOutput(this, 'Msg91SecretName', {
      value: msg91Secret.secretName,
    });
    new cdk.CfnOutput(this, 'ApiEcrRepositoryUri', {
      value: this.repository.repositoryUri,
    });
    new cdk.CfnOutput(this, 'ApiUrl', {
      value: this.apiUrl,
    });
    new cdk.CfnOutput(this, 'ApiPublicUrl', {
      value: `${this.apiUrl}/api`,
    });
    new cdk.CfnOutput(this, 'ApiDistributionId', {
      value: apiCdn.distributionId,
    });
    new cdk.CfnOutput(this, 'ApiAlbDns', {
      value: alb.loadBalancerDnsName,
    });
    new cdk.CfnOutput(this, 'CognitoUserPoolId', {
      value: props.userPool.userPoolId,
    });
    new cdk.CfnOutput(this, 'MediaBucketName', {
      value: props.mediaBucket.bucketName,
    });
    new cdk.CfnOutput(this, 'MediaCdnDomain', {
      value: props.mediaDistributionDomain,
    });
  }
}
