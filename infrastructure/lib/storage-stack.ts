import * as cdk from "aws-cdk-lib";
import * as acm from "aws-cdk-lib/aws-certificatemanager";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as s3 from "aws-cdk-lib/aws-s3";
import { Construct } from "constructs";

export interface StorageStackProps extends cdk.StackProps {
  envName: string;
  /** CloudFront UI origins that upload/read via browser PUT/GET. */
  extraCorsOrigins?: string[];
  /** us-east-1 ACM cert for the public assets hostname. */
  certificate?: acm.ICertificate;
  /** e.g. assets.dev.yyekah.com */
  assetsDomainName?: string;
}

export class StorageStack extends cdk.Stack {
  readonly mediaBucket: s3.Bucket;
  readonly distribution: cloudfront.Distribution;
  /** Public media host (custom assets domain when configured). */
  readonly publicHost: string;

  constructor(scope: Construct, id: string, props: StorageStackProps) {
    super(scope, id, props);

    this.mediaBucket = new s3.Bucket(this, "MediaBucket", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      versioned: props.envName === "prod",
      cors: [
        {
          allowedMethods: [
            s3.HttpMethods.GET,
            s3.HttpMethods.PUT,
            s3.HttpMethods.HEAD,
          ],
          allowedOrigins: [
            ...(props.envName === "prod"
              ? []
              : ["http://localhost:3000", "http://localhost:3001"]),
            ...(props.extraCorsOrigins ?? []),
          ],
          allowedHeaders: ["*"],
          exposedHeaders: ["ETag"],
          maxAge: 3000,
        },
      ],
      removalPolicy:
        props.envName === "prod"
          ? cdk.RemovalPolicy.RETAIN
          : cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: props.envName !== "prod",
      lifecycleRules: [
        {
          id: "media-cost-cleanup",
          enabled: true,
          abortIncompleteMultipartUploadAfter: cdk.Duration.days(1),
          noncurrentVersionExpiration: cdk.Duration.days(30),
          expiredObjectDeleteMarker: true,
        },
      ],
    });

    const custom =
      props.certificate && props.assetsDomainName
        ? {
            domainNames: [props.assetsDomainName],
            certificate: props.certificate,
          }
        : {};

    const mediaHeaders = new cloudfront.ResponseHeadersPolicy(
      this,
      "MediaSecurityHeaders",
      {
        comment: `yyekah-media-headers-${props.envName}`,
        securityHeadersBehavior: {
          contentTypeOptions: { override: true },
          frameOptions: {
            frameOption: cloudfront.HeadersFrameOption.DENY,
            override: true,
          },
          referrerPolicy: {
            referrerPolicy:
              cloudfront.HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN,
            override: true,
          },
          strictTransportSecurity: {
            accessControlMaxAge: cdk.Duration.seconds(31_536_000),
            includeSubdomains: true,
            override: true,
          },
          xssProtection: { protection: true, modeBlock: true, override: true },
          contentSecurityPolicy: {
            contentSecurityPolicy:
              "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'none'; script-src 'none'; object-src 'none'; frame-ancestors 'none'",
            override: true,
          },
        },
      },
    );

    this.distribution = new cloudfront.Distribution(this, "MediaCdn", {
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(
          this.mediaBucket,
        ),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachedMethods: cloudfront.CachedMethods.CACHE_GET_HEAD,
        allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD,
        responseHeadersPolicy: mediaHeaders,
      },
      comment: `yyekah-media-${props.envName}`,
      ...custom,
    });

    this.publicHost =
      props.assetsDomainName || this.distribution.distributionDomainName;

    new cdk.CfnOutput(this, "MediaBucketName", {
      value: this.mediaBucket.bucketName,
    });
    new cdk.CfnOutput(this, "MediaCdnDomain", {
      value: this.distribution.distributionDomainName,
      description:
        "CloudFront default host — Hostinger CNAME target for assets.{env}.yyekah.com",
    });
    new cdk.CfnOutput(this, "MediaAssetsHost", {
      value: this.publicHost,
      description:
        "Public media host (assets.{env}.yyekah.com when rootDomain is set)",
    });
    new cdk.CfnOutput(this, "MediaCloudFrontDistributionId", {
      value: this.distribution.distributionId,
    });
  }
}
