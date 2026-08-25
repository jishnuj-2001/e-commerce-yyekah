import * as cdk from 'aws-cdk-lib';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as s3 from 'aws-cdk-lib/aws-s3';
import { Construct } from 'constructs';
import * as path from 'path';

export interface WebStackProps extends cdk.StackProps {
  envName: string;
}

function staticSite(
  scope: Construct,
  id: string,
  comment: string,
  rewriteFn: cloudfront.Function,
): { bucket: s3.Bucket; distribution: cloudfront.Distribution } {
  const bucket = new s3.Bucket(scope, `${id}Bucket`, {
    blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
    encryption: s3.BucketEncryption.S3_MANAGED,
    enforceSSL: true,
    removalPolicy: cdk.RemovalPolicy.DESTROY,
    autoDeleteObjects: true,
  });

  const distribution = new cloudfront.Distribution(scope, `${id}Cdn`, {
    comment,
    defaultRootObject: 'index.html',
    defaultBehavior: {
      origin: origins.S3BucketOrigin.withOriginAccessControl(bucket),
      viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      cachedMethods: cloudfront.CachedMethods.CACHE_GET_HEAD,
      allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD,
      compress: true,
      functionAssociations: [
        {
          function: rewriteFn,
          eventType: cloudfront.FunctionEventType.VIEWER_REQUEST,
        },
      ],
    },
    errorResponses: [
      {
        httpStatus: 403,
        responseHttpStatus: 200,
        responsePagePath: '/index.html',
        ttl: cdk.Duration.minutes(1),
      },
      {
        httpStatus: 404,
        responseHttpStatus: 200,
        responsePagePath: '/index.html',
        ttl: cdk.Duration.minutes(1),
      },
    ],
  });

  return { bucket, distribution };
}

/**
 * Static hosting for storefront-ui + console-ui (Next export → S3 + CloudFront).
 */
export class WebStack extends cdk.Stack {
  readonly storefrontBucket: s3.Bucket;
  readonly consoleBucket: s3.Bucket;
  readonly storefrontDistribution: cloudfront.Distribution;
  readonly consoleDistribution: cloudfront.Distribution;

  constructor(scope: Construct, id: string, props: WebStackProps) {
    super(scope, id, props);

    const rewriteFn = new cloudfront.Function(this, 'SpaRewriteFn', {
      functionName: `yyekah-spa-rewrite-${props.envName}`,
      code: cloudfront.FunctionCode.fromFile({
        filePath: path.join(__dirname, 'static-spa-rewrite-fn.js'),
      }),
      runtime: cloudfront.FunctionRuntime.JS_2_0,
    });

    const storefront = staticSite(
      this,
      'Storefront',
      `yyekah-storefront-${props.envName}`,
      rewriteFn,
    );
    const consoleSite = staticSite(
      this,
      'Console',
      `yyekah-console-${props.envName}`,
      rewriteFn,
    );

    this.storefrontBucket = storefront.bucket;
    this.storefrontDistribution = storefront.distribution;
    this.consoleBucket = consoleSite.bucket;
    this.consoleDistribution = consoleSite.distribution;

    new cdk.CfnOutput(this, 'StorefrontBucketName', {
      value: this.storefrontBucket.bucketName,
    });
    new cdk.CfnOutput(this, 'StorefrontUrl', {
      value: `https://${this.storefrontDistribution.distributionDomainName}`,
    });
    new cdk.CfnOutput(this, 'StorefrontDistributionId', {
      value: this.storefrontDistribution.distributionId,
    });
    new cdk.CfnOutput(this, 'ConsoleBucketName', {
      value: this.consoleBucket.bucketName,
    });
    new cdk.CfnOutput(this, 'ConsoleUrl', {
      value: `https://${this.consoleDistribution.distributionDomainName}`,
    });
    new cdk.CfnOutput(this, 'ConsoleDistributionId', {
      value: this.consoleDistribution.distributionId,
    });
  }
}
