#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib';
import { AuthStack } from '../lib/auth-stack';
import { StorageStack } from '../lib/storage-stack';
import { ApiStack } from '../lib/api-stack';
import { WebStack } from '../lib/web-stack';

const app = new cdk.App();

const envName = app.node.tryGetContext('env') ?? 'dev';
const account = process.env.CDK_DEFAULT_ACCOUNT ?? '103731055251';
const region = process.env.CDK_DEFAULT_REGION ?? 'ap-south-1';

const env = { account, region };

const web = new WebStack(app, `YyekahWeb-${envName}`, {
  env,
  envName,
});

const storefrontOrigin = `https://${web.storefrontDistribution.distributionDomainName}`;
const consoleOrigin = `https://${web.consoleDistribution.distributionDomainName}`;

const auth = new AuthStack(app, `YyekahAuth-${envName}`, {
  env,
  envName,
  storefrontCallbackUrls: [
    'http://localhost:3000',
    'https://www.yyekah.com',
    storefrontOrigin,
  ],
  consoleCallbackUrls: [
    'http://localhost:3001',
    'https://console.yyekah.com',
    consoleOrigin,
  ],
});

const storage = new StorageStack(app, `YyekahStorage-${envName}`, {
  env,
  envName,
  extraCorsOrigins: [storefrontOrigin, consoleOrigin],
});

new ApiStack(app, `YyekahApi-${envName}`, {
  env,
  envName,
  userPool: auth.userPool,
  storefrontClientId: auth.storefrontClient.userPoolClientId,
  consoleClientId: auth.consoleClient.userPoolClientId,
  mediaBucket: storage.mediaBucket,
  mediaDistributionDomain: storage.distribution.distributionDomainName,
  extraCorsOrigins: [storefrontOrigin, consoleOrigin],
});
