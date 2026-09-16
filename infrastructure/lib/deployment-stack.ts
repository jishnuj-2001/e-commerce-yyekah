import * as cdk from "aws-cdk-lib";
import * as iam from "aws-cdk-lib/aws-iam";
import { Construct } from "constructs";

export interface DeploymentStackProps extends cdk.StackProps {
  envName: string;
  githubRepository: string;
  githubOidcRepository?: string;
}

/** Account-local GitHub OIDC role. No application/provider secrets are stored in GitHub. */
export class DeploymentStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: DeploymentStackProps) {
    super(scope, id, props);

    const provider = new iam.OpenIdConnectProvider(this, "GitHubOidc", {
      url: "https://token.actions.githubusercontent.com",
      clientIds: ["sts.amazonaws.com"],
    });
    const role = new iam.Role(this, "ReleaseRole", {
      roleName: `yyekah-release-${props.envName}`,
      assumedBy: new iam.WebIdentityPrincipal(
        provider.openIdConnectProviderArn,
        {
          StringEquals: {
            "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
            "token.actions.githubusercontent.com:sub": `repo:${
              props.githubOidcRepository ?? props.githubRepository
            }:environment:${props.envName}`,
          },
        },
      ),
      maxSessionDuration: cdk.Duration.hours(2),
      description: `Immutable YYEKAH release promotion for ${props.envName}`,
    });

    role.addToPolicy(
      new iam.PolicyStatement({
        actions: [
          "cloudformation:DescribeStacks",
          "cloudwatch:DescribeAlarms",
          "cloudfront:CreateInvalidation",
          "cloudfront:GetInvalidation",
          "ecr:BatchCheckLayerAvailability",
          "ecr:BatchGetImage",
          "ecr:CompleteLayerUpload",
          "ecr:DescribeImages",
          "ecr:GetAuthorizationToken",
          "ecr:GetDownloadUrlForLayer",
          "ecr:InitiateLayerUpload",
          "ecr:PutImage",
          "ecr:UploadLayerPart",
          "ecs:DescribeServices",
          "ecs:DescribeTaskDefinition",
          "ecs:DescribeTasks",
          "ecs:RegisterTaskDefinition",
          "ecs:RunTask",
          "ecs:UpdateService",
          "logs:GetLogEvents",
          "s3:DeleteObject",
          "s3:GetObject",
          "s3:ListBucket",
          "s3:PutObject",
          "sts:GetCallerIdentity",
        ],
        resources: ["*"],
      }),
    );
    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ["iam:PassRole"],
        resources: ["*"],
        conditions: {
          StringEquals: {
            "iam:PassedToService": "ecs-tasks.amazonaws.com",
          },
        },
      }),
    );

    new cdk.CfnOutput(this, "GitHubReleaseRoleArn", {
      value: role.roleArn,
    });
    new cdk.CfnOutput(this, "TargetAccountId", {
      value: this.account,
    });
  }
}
