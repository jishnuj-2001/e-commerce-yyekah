import * as cdk from "aws-cdk-lib";
import * as cognito from "aws-cdk-lib/aws-cognito";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as secretsmanager from "aws-cdk-lib/aws-secretsmanager";
import { Match, Template } from "aws-cdk-lib/assertions";
import { ApiStack } from "../lib/api-stack";
import { AuthStack } from "../lib/auth-stack";
import { hostsForEnv } from "../lib/domain-hosts";
import { StorageStack } from "../lib/storage-stack";

test("dev hosts include assets.dev.yyekah.com under *.dev.yyekah.com", () => {
  const h = hostsForEnv("dev", "yyekah.com");
  expect(h.assets).toBe("assets.dev.yyekah.com");
  expect(h.api).toBe("api.dev.yyekah.com");
  expect(h.certPrimary).toBe("dev.yyekah.com");
  expect(h.certSans).toContain("*.dev.yyekah.com");
});

test("prod hosts include assets.yyekah.com under *.yyekah.com", () => {
  const h = hostsForEnv("prod", "yyekah.com");
  expect(h.assets).toBe("assets.yyekah.com");
  expect(h.certSans).toContain("*.yyekah.com");
});

test("media storage cleans stale versions and incomplete uploads", () => {
  const app = new cdk.App();
  const stack = new StorageStack(app, "StorageTest", { envName: "dev" });
  Template.fromStack(stack).hasResourceProperties("AWS::S3::Bucket", {
    LifecycleConfiguration: {
      Rules: Match.arrayWith([
        Match.objectLike({
          Id: "media-cost-cleanup",
          Status: "Enabled",
          AbortIncompleteMultipartUpload: { DaysAfterInitiation: 1 },
          NoncurrentVersionExpiration: { NoncurrentDays: 30 },
          ExpiredObjectDeleteMarker: true,
        }),
      ]),
    },
  });
});

test("API probes liveness and applies repository and account cost controls", () => {
  const app = new cdk.App();
  const support = new cdk.Stack(app, "Support");
  const stack = new ApiStack(app, "ApiTest", {
    envName: "dev",
    staffUserPool: cognito.UserPool.fromUserPoolId(
      support,
      "StaffPool",
      "ap-south-1_staff",
    ),
    customerUserPool: cognito.UserPool.fromUserPoolId(
      support,
      "CustomerPool",
      "ap-south-1_customer",
    ),
    staffClientId: "staff-client",
    customerClientId: "customer-client",
    mediaBucket: s3.Bucket.fromBucketName(support, "Media", "media-test"),
    mediaDistributionDomain: "assets.example.com",
    storefrontPublicUrl: "https://dev.example.com",
    costAnomalyMonitorArn:
      "arn:aws:ce::123456789012:anomalymonitor/example-monitor",
    brevoSecret: secretsmanager.Secret.fromSecretNameV2(
      support,
      "Brevo",
      "brevo-test",
    ),
  });
  const template = Template.fromStack(stack);

  template.hasResourceProperties("AWS::ECR::Repository", {
    LifecyclePolicy: {
      LifecyclePolicyText: Match.serializedJson(
        Match.objectLike({
          rules: Match.arrayWith([
            Match.objectLike({
              selection: Match.objectLike({ countNumber: 10 }),
            }),
          ]),
        }),
      ),
    },
  });
  template.hasResourceProperties("AWS::ECS::TaskDefinition", {
    ContainerDefinitions: Match.arrayWith([
      Match.objectLike({
        Environment: Match.arrayWith([
          Match.objectLike({ Name: "ENV_CLASS", Value: "dev" }),
          Match.objectLike({
            Name: "STOREFRONT_PUBLIC_URL",
            Value: "https://dev.example.com",
          }),
        ]),
        HealthCheck: {
          Command: Match.arrayWith([
            "wget -qO- http://localhost:4000/api/health/live || exit 1",
          ]),
        },
      }),
    ]),
  });
  template.hasResourceProperties("AWS::ElasticLoadBalancingV2::TargetGroup", {
    HealthCheckPath: "/api/health/live",
  });
  template.resourceCountIs("AWS::Budgets::Budget", 1);
  template.resourceCountIs("AWS::CE::AnomalyMonitor", 0);
  template.resourceCountIs("AWS::CE::AnomalySubscription", 1);
  template.resourceCountIs("AWS::CloudWatch::Alarm", 2);
});

test("auth Lambdas retain logs for one week", () => {
  const app = new cdk.App();
  const stack = new AuthStack(app, "AuthTest", {
    env: { account: "123456789012", region: "ap-south-1" },
    envName: "dev",
    storefrontCallbackUrls: ["http://localhost:3000"],
    consoleCallbackUrls: ["http://localhost:3001"],
  });

  const template = Template.fromStack(stack);
  template.resourceCountIs("AWS::Logs::LogGroup", 4);
  template.allResourcesProperties("AWS::Logs::LogGroup", {
    RetentionInDays: 7,
  });
});
