import * as cdk from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { DeploymentStack } from "../lib/deployment-stack";

test("release role trusts only the configured repository environment via OIDC", () => {
  const app = new cdk.App();
  const stack = new DeploymentStack(app, "DeploymentTest", {
    env: { account: "123456789012", region: "ap-south-1" },
    envName: "qa",
    githubRepository: "owner/repository",
    githubOidcRepository: "owner@100/repository@200",
  });
  const template = Template.fromStack(stack);

  template.hasResourceProperties("AWS::IAM::Role", {
    RoleName: "yyekah-release-qa",
    AssumeRolePolicyDocument: {
      Statement: Match.arrayWith([
        Match.objectLike({
          Condition: Match.objectLike({
            StringEquals: Match.objectLike({
              "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
              "token.actions.githubusercontent.com:sub":
                "repo:owner@100/repository@200:environment:qa",
            }),
          }),
        }),
      ]),
    },
  });
});
