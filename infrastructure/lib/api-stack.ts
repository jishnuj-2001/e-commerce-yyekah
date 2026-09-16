import * as cdk from "aws-cdk-lib";
import * as acm from "aws-cdk-lib/aws-certificatemanager";
import * as budgets from "aws-cdk-lib/aws-budgets";
import * as ce from "aws-cdk-lib/aws-ce";
import * as cloudwatch from "aws-cdk-lib/aws-cloudwatch";
import * as cloudwatchActions from "aws-cdk-lib/aws-cloudwatch-actions";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as cognito from "aws-cdk-lib/aws-cognito";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as ecr from "aws-cdk-lib/aws-ecr";
import * as ecs from "aws-cdk-lib/aws-ecs";
import * as elbv2 from "aws-cdk-lib/aws-elasticloadbalancingv2";
import * as iam from "aws-cdk-lib/aws-iam";
import * as logs from "aws-cdk-lib/aws-logs";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as secretsmanager from "aws-cdk-lib/aws-secretsmanager";
import * as sns from "aws-cdk-lib/aws-sns";
import { Construct } from "constructs";

export interface ApiStackProps extends cdk.StackProps {
  envName: string;
  bootstrapImage?: boolean;
  staffUserPool: cognito.IUserPool;
  customerUserPool: cognito.IUserPool;
  staffClientId: string;
  customerClientId: string;
  mediaBucket: s3.IBucket;
  mediaDistributionDomain: string;
  mediaCloudFrontDistributionId?: string;
  /** Extra browser origins allowed by CORS (CloudFront UI URLs). */
  extraCorsOrigins?: string[];
  /** us-east-1 ACM cert for CloudFront custom domain. */
  certificate?: acm.ICertificate;
  apiDomainName?: string;
  storefrontPublicUrl: string;
  brevoSecret: secretsmanager.ISecret;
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

    const neonSecret = new secretsmanager.Secret(this, "NeonDatabaseUrl", {
      secretName: `yyekah/${props.envName}/neon-database-url`,
      description:
        "Replace with real Neon DATABASE_URL. Plain string secret value.",
    });

    const customerJwtSecret = new secretsmanager.Secret(this, "CustomerJwt", {
      secretName: `yyekah/${props.envName}/customer-jwt`,
      description: "Customer JWT signing secret (auto-generated).",
      generateSecretString: {
        excludePunctuation: true,
        passwordLength: 48,
      },
    });

    const razorpaySecret = new secretsmanager.Secret(this, "RazorpayConfig", {
      secretName: `yyekah/${props.envName}/razorpay`,
      description:
        "JSON: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET",
      secretObjectValue: {
        RAZORPAY_KEY_ID: cdk.SecretValue.unsafePlainText("replace-me"),
        RAZORPAY_KEY_SECRET: cdk.SecretValue.unsafePlainText("replace-me"),
        RAZORPAY_WEBHOOK_SECRET: cdk.SecretValue.unsafePlainText("replace-me"),
      },
    });

    const delhiverySecret = new secretsmanager.Secret(this, "DelhiveryConfig", {
      secretName: `yyekah/${props.envName}/delhivery`,
      description:
        "JSON: DELHIVERY_API_TOKEN. Staging TEST token for non-prod; live token for prod.",
      secretObjectValue: {
        DELHIVERY_API_TOKEN: cdk.SecretValue.unsafePlainText("replace-me"),
      },
    });

    const neonMgmtSecret = new secretsmanager.Secret(this, "NeonMgmtConfig", {
      secretName: `yyekah/${props.envName}/neon-mgmt`,
      description:
        "JSON: NEON_API_KEY, NEON_PROJECT_ID (usage polling; not DATABASE_URL)",
      secretObjectValue: {
        NEON_API_KEY: cdk.SecretValue.unsafePlainText("replace-me"),
        NEON_PROJECT_ID: cdk.SecretValue.unsafePlainText("replace-me"),
      },
    });

    const apiServiceName = `yyekah-api-${props.envName}`;
    const isProd = props.envName === "prod";
    const delhiveryEnv: Record<string, string> = isProd
      ? {
          SHIPPING_PROVIDER: "delhivery",
          DELHIVERY_BASE_URL: "https://track.delhivery.com",
          DELHIVERY_AUTO_CREATE_WAREHOUSE: "false",
          DELHIVERY_SIM_PICKUP: "false",
          DELHIVERY_SIM_AFTER_PICKUP: "false",
        }
      : {
          SHIPPING_PROVIDER: "delhivery",
          DELHIVERY_BASE_URL: "https://staging-express.delhivery.com",
          DELHIVERY_CLIENT: "bba663-JISHNUJ-do-B2C",
          DELHIVERY_PICKUP_NAME: "bba663-JISHNUJ-do-B2C",
          DELHIVERY_AUTO_CREATE_WAREHOUSE: "false",
          DELHIVERY_SIM_PICKUP: "true",
          DELHIVERY_SIM_AFTER_PICKUP: "true",
        };

    const emailLogoUrl =
      "https://d3dkk5ij56181z.cloudfront.net/brand/logo-ink.png";

    this.repository = new ecr.Repository(this, "ApiRepository", {
      repositoryName: `yyekah-api-${props.envName}`,
      imageTagMutability: ecr.TagMutability.IMMUTABLE,
      imageScanOnPush: true,
      removalPolicy:
        props.envName === "prod"
          ? cdk.RemovalPolicy.RETAIN
          : cdk.RemovalPolicy.DESTROY,
      emptyOnDelete: props.envName !== "prod",
      lifecycleRules: [
        {
          description: "Retain only recent deployable images",
          maxImageCount: isProd ? 20 : 10,
          rulePriority: 1,
          tagStatus: ecr.TagStatus.ANY,
        },
      ],
    });

    const costAlerts = new sns.Topic(this, "CostAlerts", {
      topicName: `yyekah-cost-alerts-${props.envName}`,
    });
    for (const principal of [
      "budgets.amazonaws.com",
      "costalerts.amazonaws.com",
    ]) {
      costAlerts.addToResourcePolicy(
        new iam.PolicyStatement({
          principals: [new iam.ServicePrincipal(principal)],
          actions: ["sns:Publish"],
          resources: [costAlerts.topicArn],
        }),
      );
    }
    new budgets.CfnBudget(this, "MonthlyCostBudget", {
      budget: {
        budgetName: `yyekah-${props.envName}-monthly-cost`,
        budgetType: "COST",
        timeUnit: "MONTHLY",
        budgetLimit: {
          amount: isProd ? 75 : 25,
          unit: "USD",
        },
      },
      notificationsWithSubscribers: [
        {
          notification: {
            comparisonOperator: "GREATER_THAN",
            notificationType: "FORECASTED",
            threshold: 80,
            thresholdType: "PERCENTAGE",
          },
          subscribers: [
            { address: costAlerts.topicArn, subscriptionType: "SNS" },
          ],
        },
        {
          notification: {
            comparisonOperator: "GREATER_THAN",
            notificationType: "ACTUAL",
            threshold: 100,
            thresholdType: "PERCENTAGE",
          },
          subscribers: [
            { address: costAlerts.topicArn, subscriptionType: "SNS" },
          ],
        },
      ],
    });
    const anomalyMonitor = new ce.CfnAnomalyMonitor(
      this,
      "CostAnomalyMonitor",
      {
        monitorName: `yyekah-${props.envName}-service-costs`,
        monitorType: "DIMENSIONAL",
        monitorDimension: "SERVICE",
      },
    );
    new ce.CfnAnomalySubscription(this, "CostAnomalySubscription", {
      subscriptionName: `yyekah-${props.envName}-cost-anomalies`,
      frequency: "IMMEDIATE",
      monitorArnList: [anomalyMonitor.attrMonitorArn],
      threshold: isProd ? 10 : 5,
      subscribers: [{ address: costAlerts.topicArn, type: "SNS" }],
    });

    const vpc = new ec2.Vpc(this, "ApiVpc", {
      maxAzs: 2,
      natGateways: 0,
      subnetConfiguration: [
        {
          name: "Public",
          subnetType: ec2.SubnetType.PUBLIC,
          cidrMask: 24,
        },
      ],
    });

    const cluster = new ecs.Cluster(this, "ApiCluster", {
      vpc,
      clusterName: `yyekah-api-${props.envName}`,
    });

    const taskRole = new iam.Role(this, "ApiTaskRole", {
      assumedBy: new iam.ServicePrincipal("ecs-tasks.amazonaws.com"),
    });
    props.mediaBucket.grantReadWrite(taskRole);
    neonSecret.grantRead(taskRole);
    customerJwtSecret.grantRead(taskRole);
    razorpaySecret.grantRead(taskRole);
    delhiverySecret.grantRead(taskRole);
    neonMgmtSecret.grantRead(taskRole);
    props.brevoSecret.grantRead(taskRole);
    taskRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ["cloudwatch:GetMetricData", "cloudwatch:GetMetricStatistics"],
        resources: ["*"],
      }),
    );
    taskRole.addToPolicy(
      new iam.PolicyStatement({
        actions: [
          "cognito-idp:AdminCreateUser",
          "cognito-idp:AdminAddUserToGroup",
          "cognito-idp:AdminDeleteUser",
          "cognito-idp:AdminGetUser",
        ],
        resources: [props.staffUserPool.userPoolArn],
      }),
    );

    const executionRole = new iam.Role(this, "ApiExecutionRole", {
      assumedBy: new iam.ServicePrincipal("ecs-tasks.amazonaws.com"),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName(
          "service-role/AmazonECSTaskExecutionRolePolicy",
        ),
      ],
    });
    neonSecret.grantRead(executionRole);
    customerJwtSecret.grantRead(executionRole);
    razorpaySecret.grantRead(executionRole);
    delhiverySecret.grantRead(executionRole);
    neonMgmtSecret.grantRead(executionRole);
    props.brevoSecret.grantRead(executionRole);

    const logGroup = new logs.LogGroup(this, "ApiLogs", {
      logGroupName: `/yyekah/${props.envName}/api`,
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const corsOrigins = [
      ...(isProd ? [] : ["http://localhost:3000", "http://localhost:3001"]),
      ...(props.extraCorsOrigins ?? []),
    ].join(",");

    const taskDef = new ecs.FargateTaskDefinition(this, "ApiTask", {
      memoryLimitMiB: 512,
      cpu: 256,
      taskRole,
      executionRole,
    });

    const container = taskDef.addContainer("api", {
      image: props.bootstrapImage
        ? ecs.ContainerImage.fromRegistry(
            "public.ecr.aws/docker/library/busybox:1.36",
          )
        : ecs.ContainerImage.fromEcrRepository(this.repository, "latest"),
      ...(props.bootstrapImage
        ? {
            command: [
              "sh",
              "-c",
              'mkdir -p /www/api/health && echo \'{"status":"bootstrap"}\' > /www/api/health/live && httpd -f -p 4000 -h /www',
            ],
          }
        : {}),
      logging: ecs.LogDrivers.awsLogs({
        streamPrefix: "api",
        logGroup,
      }),
      environment: {
        PORT: "4000",
        NODE_ENV: "production",
        ENV_NAME: props.envName,
        ENV_CLASS: props.envName,
        CORS_ORIGINS: corsOrigins,
        AUTH_DISABLED: "false",
        PAYMENTS_DISABLED: "false",
        COGNITO_REGION: this.region,
        COGNITO_STAFF_USER_POOL_ID: props.staffUserPool.userPoolId,
        COGNITO_CUSTOMER_USER_POOL_ID: props.customerUserPool.userPoolId,
        COGNITO_USER_POOL_ID: props.staffUserPool.userPoolId,
        COGNITO_CLIENT_ID_STOREFRONT: props.customerClientId,
        COGNITO_CLIENT_ID_CONSOLE: props.staffClientId,
        AWS_REGION: this.region,
        MEDIA_BUCKET: props.mediaBucket.bucketName,
        MEDIA_CDN_DOMAIN: props.mediaDistributionDomain,
        ...(props.mediaCloudFrontDistributionId
          ? { MEDIA_CLOUDFRONT_DIST_ID: props.mediaCloudFrontDistributionId }
          : {}),
        CUSTOMER_JWT_ACCESS_TTL: "1h",
        CUSTOMER_JWT_REFRESH_TTL: "14d",
        // None so localhost / CloudFront UIs can send cookies to the API host.
        COOKIE_SAMESITE: "none",
        EMAIL_TRANSPORT: "brevo",
        EMAIL_FROM_AUTH: "hello@yyekah.com",
        EMAIL_FROM_ORDERS: "hello@yyekah.com",
        EMAIL_FROM_SUPPORT: "hello@yyekah.com",
        EMAIL_FROM_ANNOUNCEMENTS: "hello@yyekah.com",
        EMAIL_FROM_CATALOG: "hello@yyekah.com",
        EMAIL_REPLY_TO: "hello@yyekah.com",
        EMAIL_OTP_MAX_PER_HOUR: "3",
        EMAIL_OTP_MAX_PER_DAY: "10",
        EMAIL_LOGO_URL: emailLogoUrl,
        // Shop login: Cognito CUSTOM_AUTH + Brevo OTP (not mock 123456).
        STOREFRONT_TEST_AUTH: "false",
        STOREFRONT_PUBLIC_URL: props.storefrontPublicUrl,
        ECS_CLUSTER: `yyekah-api-${props.envName}`,
        ECS_SERVICE: apiServiceName,
        ECS_TASK_CPU: "256",
        ECS_TASK_MEMORY_MB: "512",
        ECS_DESIRED_COUNT: "1",
        NEON_COMPUTE_LIMIT_CU_H: "100",
        NEON_STORAGE_LIMIT_GB: "0.5",
        NEON_TRANSFER_LIMIT_GB: "5",
        ...delhiveryEnv,
      },
      secrets: {
        DATABASE_URL: ecs.Secret.fromSecretsManager(neonSecret),
        CUSTOMER_JWT_SECRET: ecs.Secret.fromSecretsManager(customerJwtSecret),
        RAZORPAY_KEY_ID: ecs.Secret.fromSecretsManager(
          razorpaySecret,
          "RAZORPAY_KEY_ID",
        ),
        RAZORPAY_KEY_SECRET: ecs.Secret.fromSecretsManager(
          razorpaySecret,
          "RAZORPAY_KEY_SECRET",
        ),
        RAZORPAY_WEBHOOK_SECRET: ecs.Secret.fromSecretsManager(
          razorpaySecret,
          "RAZORPAY_WEBHOOK_SECRET",
        ),
        DELHIVERY_API_TOKEN: ecs.Secret.fromSecretsManager(
          delhiverySecret,
          "DELHIVERY_API_TOKEN",
        ),
        NEON_API_KEY: ecs.Secret.fromSecretsManager(
          neonMgmtSecret,
          "NEON_API_KEY",
        ),
        NEON_PROJECT_ID: ecs.Secret.fromSecretsManager(
          neonMgmtSecret,
          "NEON_PROJECT_ID",
        ),
        BREVO_API_KEY: ecs.Secret.fromSecretsManager(
          props.brevoSecret,
          "apiKey",
        ),
      },
      healthCheck: {
        command: [
          "CMD-SHELL",
          "wget -qO- http://localhost:4000/api/health/live || exit 1",
        ],
        interval: cdk.Duration.seconds(30),
        timeout: cdk.Duration.seconds(5),
        retries: 3,
        startPeriod: cdk.Duration.seconds(60),
      },
    });
    container.addPortMappings({ containerPort: 4000 });

    const svcSg = new ec2.SecurityGroup(this, "ApiServiceSg", {
      vpc,
      allowAllOutbound: true,
      description: "YYEKAH API tasks",
    });
    const albSg = new ec2.SecurityGroup(this, "ApiAlbSg", {
      vpc,
      allowAllOutbound: true,
      description: "YYEKAH API ALB",
    });
    albSg.addIngressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(80), "HTTP");
    svcSg.addIngressRule(albSg, ec2.Port.tcp(4000), "ALB to API");

    const service = new ecs.FargateService(this, "ApiService", {
      cluster,
      serviceName: apiServiceName,
      taskDefinition: taskDef,
      desiredCount: 1,
      assignPublicIp: true,
      securityGroups: [svcSg],
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
      circuitBreaker: { rollback: true },
      minHealthyPercent: 100,
      maxHealthyPercent: 200,
      healthCheckGracePeriod: cdk.Duration.seconds(90),
    });

    const alb = new elbv2.ApplicationLoadBalancer(this, "ApiAlb", {
      vpc,
      internetFacing: true,
      securityGroup: albSg,
    });
    container.addEnvironment("ECS_ALB_NAME", alb.loadBalancerFullName);
    const listener = alb.addListener("Http", { port: 80, open: true });
    const targetGroup = listener.addTargets("ApiTargets", {
      port: 4000,
      protocol: elbv2.ApplicationProtocol.HTTP,
      targets: [service],
      healthCheck: {
        path: "/api/health/live",
        healthyHttpCodes: "200",
        interval: cdk.Duration.seconds(30),
      },
      deregistrationDelay: cdk.Duration.seconds(15),
    });
    const unhealthyHostsAlarm = new cloudwatch.Alarm(
      this,
      "ApiUnhealthyHostsAlarm",
      {
        alarmName: `Yyekah-${props.envName}-Api-UnhealthyHosts`,
        metric: targetGroup.metricUnhealthyHostCount({
          period: cdk.Duration.minutes(1),
          statistic: "Maximum",
        }),
        threshold: 0,
        evaluationPeriods: 1,
        datapointsToAlarm: 1,
        comparisonOperator:
          cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      },
    );
    const target5xxAlarm = new cloudwatch.Alarm(this, "ApiTarget5xxAlarm", {
      alarmName: `Yyekah-${props.envName}-Api-Target5xx`,
      metric: targetGroup.metricHttpCodeTarget(
        elbv2.HttpCodeTarget.TARGET_5XX_COUNT,
        {
          period: cdk.Duration.minutes(1),
          statistic: "Sum",
        },
      ),
      threshold: 5,
      evaluationPeriods: 1,
      datapointsToAlarm: 1,
      comparisonOperator:
        cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });
    unhealthyHostsAlarm.addAlarmAction(
      new cloudwatchActions.SnsAction(costAlerts),
    );
    target5xxAlarm.addAlarmAction(new cloudwatchActions.SnsAction(costAlerts));

    const apiCdn = new cloudfront.Distribution(this, "ApiCdn", {
      comment: `yyekah-api-${props.envName}`,
      ...(props.certificate && props.apiDomainName
        ? {
            domainNames: [props.apiDomainName],
            certificate: props.certificate,
          }
        : {}),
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

    this.apiUrl = props.apiDomainName
      ? `https://${props.apiDomainName}`
      : `https://${apiCdn.distributionDomainName}`;
    container.addEnvironment("API_CLOUDFRONT_DIST_ID", apiCdn.distributionId);

    new cdk.CfnOutput(this, "NeonSecretName", {
      value: neonSecret.secretName,
    });
    new cdk.CfnOutput(this, "RazorpaySecretName", {
      value: razorpaySecret.secretName,
    });
    new cdk.CfnOutput(this, "DelhiverySecretName", {
      value: delhiverySecret.secretName,
    });
    new cdk.CfnOutput(this, "BrevoSecretName", {
      value: props.brevoSecret.secretName,
    });
    new cdk.CfnOutput(this, "ApiEcrRepositoryUri", {
      value: this.repository.repositoryUri,
    });
    new cdk.CfnOutput(this, "ApiClusterName", {
      value: cluster.clusterName,
    });
    new cdk.CfnOutput(this, "ApiServiceName", {
      value: service.serviceName,
    });
    new cdk.CfnOutput(this, "ApiUrl", {
      value: this.apiUrl,
    });
    new cdk.CfnOutput(this, "ApiPublicUrl", {
      value: `${this.apiUrl}/api`,
    });
    new cdk.CfnOutput(this, "ApiCloudFrontDomain", {
      value: apiCdn.distributionDomainName,
    });
    new cdk.CfnOutput(this, "ApiDistributionId", {
      value: apiCdn.distributionId,
    });
    new cdk.CfnOutput(this, "ApiAlbDns", {
      value: alb.loadBalancerDnsName,
    });
    new cdk.CfnOutput(this, "StaffUserPoolId", {
      value: props.staffUserPool.userPoolId,
    });
    new cdk.CfnOutput(this, "CustomerUserPoolId", {
      value: props.customerUserPool.userPoolId,
    });
    new cdk.CfnOutput(this, "CognitoUserPoolId", {
      value: props.staffUserPool.userPoolId,
    });
    new cdk.CfnOutput(this, "MediaBucketName", {
      value: props.mediaBucket.bucketName,
    });
    new cdk.CfnOutput(this, "MediaCdnDomain", {
      value: props.mediaDistributionDomain,
      description:
        "MEDIA_CDN_DOMAIN on ECS (custom assets host when rootDomain is set)",
    });
    new cdk.CfnOutput(this, "MediaAssetsHost", {
      value: props.mediaDistributionDomain,
    });
  }
}
