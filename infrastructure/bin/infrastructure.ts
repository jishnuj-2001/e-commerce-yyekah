#!/usr/bin/env node
import * as cdk from "aws-cdk-lib";
import { AuthStack } from "../lib/auth-stack";
import { StorageStack } from "../lib/storage-stack";
import { ApiStack } from "../lib/api-stack";
import { WebStack } from "../lib/web-stack";
import { EdgeCertStack } from "../lib/edge-cert-stack";
import { hostsForEnv } from "../lib/domain-hosts";
import { DeploymentStack } from "../lib/deployment-stack";

const app = new cdk.App();

const envName = app.node.tryGetContext("env") ?? "dev";
if (!["dev", "qa", "prod"].includes(envName)) {
  throw new Error("CDK context env must be one of dev, qa, or prod.");
}
const account = process.env.CDK_DEFAULT_ACCOUNT;
const region = process.env.CDK_DEFAULT_REGION ?? "ap-south-1";
if (!account || !/^\d{12}$/.test(account)) {
  throw new Error(
    "CDK_DEFAULT_ACCOUNT must be an explicit 12-digit target account; no account fallback is permitted.",
  );
}
const rootDomain = (
  app.node.tryGetContext("rootDomain") as string | undefined
)?.trim();
const githubRepository = (
  (app.node.tryGetContext("githubRepository") as string | undefined) ??
  process.env.GITHUB_REPOSITORY
)?.trim();
const githubOidcRepository = (
  app.node.tryGetContext("githubOidcRepository") as string | undefined
)?.trim();
const bootstrapImage =
  String(app.node.tryGetContext("bootstrapImage") ?? "false").toLowerCase() ===
  "true";
const costAnomalyMonitorArn = (
  app.node.tryGetContext("costAnomalyMonitorArn") as string | undefined
)?.trim();

const customerPoolEmailFrom =
  (
    app.node.tryGetContext("customerPoolEmailFrom") as string | undefined
  )?.trim() || "hello@yyekah.com";

const env = { account, region };

if (githubRepository) {
  new DeploymentStack(app, `YyekahDeployment-${envName}`, {
    env,
    envName,
    githubRepository,
    githubOidcRepository,
  });
}

const hosts = rootDomain ? hostsForEnv(envName, rootDomain) : undefined;

const edgeCert = rootDomain
  ? new EdgeCertStack(app, `YyekahEdgeCert-${envName}`, {
      env: { account, region: "us-east-1" },
      crossRegionReferences: true,
      envName,
      rootDomain,
    })
  : undefined;

const web = new WebStack(app, `YyekahWeb-${envName}`, {
  env,
  crossRegionReferences: !!edgeCert,
  envName,
  certificate: edgeCert?.certificate,
  storefrontDomainName: hosts?.storefront,
  consoleDomainName: hosts?.console,
});

const storefrontCfOrigin = `https://${web.storefrontDistribution.distributionDomainName}`;
const consoleCfOrigin = `https://${web.consoleDistribution.distributionDomainName}`;
const storefrontCustomOrigin = hosts
  ? `https://${hosts.storefront}`
  : undefined;
const consoleCustomOrigin = hosts ? `https://${hosts.console}` : undefined;
const includeCloudFrontBootstrapOrigin = !hosts || envName !== "prod";

const storefrontOrigins = [
  ...(includeCloudFrontBootstrapOrigin ? [storefrontCfOrigin] : []),
  ...(storefrontCustomOrigin ? [storefrontCustomOrigin] : []),
];
const consoleOrigins = [
  ...(includeCloudFrontBootstrapOrigin ? [consoleCfOrigin] : []),
  ...(consoleCustomOrigin ? [consoleCustomOrigin] : []),
];
const localStorefrontOrigins =
  envName === "prod" ? [] : ["http://localhost:3000"];
const localConsoleOrigins = envName === "prod" ? [] : ["http://localhost:3001"];

const auth = new AuthStack(app, `YyekahAuth-${envName}`, {
  env,
  envName,
  customerPoolEmailFrom,
  apiBaseUrl: hosts ? `https://${hosts.api}` : undefined,
  storefrontCallbackUrls: [...localStorefrontOrigins, ...storefrontOrigins],
  consoleCallbackUrls: [...localConsoleOrigins, ...consoleOrigins],
});

const corsOrigins = [...storefrontOrigins, ...consoleOrigins];

const storage = new StorageStack(app, `YyekahStorage-${envName}`, {
  env,
  crossRegionReferences: !!edgeCert,
  envName,
  extraCorsOrigins: corsOrigins,
  certificate: edgeCert?.certificate,
  assetsDomainName: hosts?.assets,
});

new ApiStack(app, `YyekahApi-${envName}`, {
  env,
  crossRegionReferences: !!edgeCert,
  envName,
  bootstrapImage,
  costAnomalyMonitorArn,
  staffUserPool: auth.staffUserPool,
  customerUserPool: auth.customerUserPool,
  staffClientId: auth.consoleClient.userPoolClientId,
  customerClientId: auth.storefrontClient.userPoolClientId,
  mediaBucket: storage.mediaBucket,
  mediaDistributionDomain: storage.publicHost,
  mediaCloudFrontDistributionId: storage.distribution.distributionId,
  extraCorsOrigins: corsOrigins,
  certificate: edgeCert?.certificate,
  apiDomainName: hosts?.api,
  storefrontPublicUrl: web.storefrontUrl,
  brevoSecret: auth.brevoSecret,
});
