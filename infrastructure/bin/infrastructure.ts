#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib';
import { AuthStack } from '../lib/auth-stack';
import { StorageStack } from '../lib/storage-stack';
import { ApiStack } from '../lib/api-stack';
import { WebStack } from '../lib/web-stack';
import { SesStack } from '../lib/ses-stack';
import { EdgeCertStack } from '../lib/edge-cert-stack';
import { hostsForEnv } from '../lib/domain-hosts';

const app = new cdk.App();

const envName = app.node.tryGetContext('env') ?? 'dev';
const account = process.env.CDK_DEFAULT_ACCOUNT ?? '103731055251';
const region = process.env.CDK_DEFAULT_REGION ?? 'ap-south-1';
const rootDomain = (
  app.node.tryGetContext('rootDomain') as string | undefined
)?.trim();

const customerPoolEmailFrom =
  (app.node.tryGetContext('customerPoolEmailFrom') as string | undefined)?.trim() ||
  (envName === 'prod' ? 'hello@yyekah.com' : 'scenariolyf@gmail.com');

const sesSandboxFrom =
  (app.node.tryGetContext('sesSandboxFrom') as string | undefined)?.trim() ||
  (envName === 'prod' ? undefined : 'scenariolyf@gmail.com');

const env = { account, region };

const hosts = rootDomain ? hostsForEnv(envName, rootDomain) : undefined;

const edgeCert = rootDomain
  ? new EdgeCertStack(app, `YyekahEdgeCert-${envName}`, {
      env: { account, region: 'us-east-1' },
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

const storefrontOrigins = [
  storefrontCfOrigin,
  ...(storefrontCustomOrigin ? [storefrontCustomOrigin] : []),
];
const consoleOrigins = [
  consoleCfOrigin,
  ...(consoleCustomOrigin ? [consoleCustomOrigin] : []),
];

const auth = new AuthStack(app, `YyekahAuth-${envName}`, {
  env,
  envName,
  customerPoolEmailFrom,
  storefrontCallbackUrls: [
    'http://localhost:3000',
    'https://www.yyekah.com',
    ...storefrontOrigins,
  ],
  consoleCallbackUrls: [
    'http://localhost:3001',
    'https://console.yyekah.com',
    ...consoleOrigins,
  ],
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

new SesStack(app, `YyekahSes-${envName}`, {
  env,
  envName,
  sandboxEmailIdentity: sesSandboxFrom,
  rootDomain: rootDomain || undefined,
});

new ApiStack(app, `YyekahApi-${envName}`, {
  env,
  crossRegionReferences: !!edgeCert,
  envName,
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
});
