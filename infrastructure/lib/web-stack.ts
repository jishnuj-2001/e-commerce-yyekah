import * as cdk from "aws-cdk-lib";
import * as acm from "aws-cdk-lib/aws-certificatemanager";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as s3 from "aws-cdk-lib/aws-s3";
import { Construct } from "constructs";
import * as path from "path";

export interface WebStackProps extends cdk.StackProps {
  envName: string;
  /** us-east-1 ACM cert (required when custom domain names are set). */
  certificate?: acm.ICertificate;
  storefrontDomainName?: string;
  consoleDomainName?: string;
}

/** Shopper CSP: API + media + Razorpay checkout + Cognito. No API CSP here. */
const STOREFRONT_CSP = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "script-src 'self' 'unsafe-inline' https://checkout.razorpay.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.yyekah.com https://*.cloudfront.net https://images.unsplash.com",
  "font-src 'self' data:",
  "connect-src 'self' https://*.yyekah.com https://*.cloudfront.net https://cognito-idp.ap-south-1.amazonaws.com https://*.amazonaws.com https://api.razorpay.com https://lumberjack.razorpay.com",
  "frame-src https://api.razorpay.com https://checkout.razorpay.com https://*.razorpay.com",
  "media-src 'self' blob: https://*.yyekah.com https://*.cloudfront.net",
].join("; ");

function commonSecurityHeaders(): cloudfront.ResponseSecurityHeadersBehavior {
  return {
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
  };
}

function staticSite(
  scope: Construct,
  id: string,
  comment: string,
  rewriteFn: cloudfront.Function,
  headersPolicy: cloudfront.IResponseHeadersPolicy,
  custom?: {
    certificate: acm.ICertificate;
    domainName: string;
  },
  retain = false,
): { bucket: s3.Bucket; distribution: cloudfront.Distribution } {
  const bucket = new s3.Bucket(scope, `${id}Bucket`, {
    blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
    encryption: s3.BucketEncryption.S3_MANAGED,
    enforceSSL: true,
    versioned: true,
    removalPolicy: retain
      ? cdk.RemovalPolicy.RETAIN
      : cdk.RemovalPolicy.DESTROY,
    autoDeleteObjects: !retain,
  });

  const distribution = new cloudfront.Distribution(scope, `${id}Cdn`, {
    comment,
    defaultRootObject: "index.html",
    ...(custom
      ? {
          domainNames: [custom.domainName],
          certificate: custom.certificate,
        }
      : {}),
    defaultBehavior: {
      origin: origins.S3BucketOrigin.withOriginAccessControl(bucket),
      viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      cachedMethods: cloudfront.CachedMethods.CACHE_GET_HEAD,
      allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD,
      compress: true,
      responseHeadersPolicy: headersPolicy,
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
        responsePagePath: "/index.html",
        ttl: cdk.Duration.minutes(1),
      },
      {
        httpStatus: 404,
        responseHttpStatus: 200,
        responsePagePath: "/index.html",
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
  /** Public storefront URL (custom domain when configured). */
  readonly storefrontUrl: string;
  /** Public console URL (custom domain when configured). */
  readonly consoleUrl: string;

  constructor(scope: Construct, id: string, props: WebStackProps) {
    super(scope, id, props);

    const rewriteFn = new cloudfront.Function(this, "SpaRewriteFn", {
      functionName: `yyekah-spa-rewrite-${props.envName}`,
      code: cloudfront.FunctionCode.fromFile({
        filePath: path.join(__dirname, "static-spa-rewrite-fn.js"),
      }),
      runtime: cloudfront.FunctionRuntime.JS_2_0,
    });

    const storefrontHeaders = new cloudfront.ResponseHeadersPolicy(
      this,
      "StorefrontSecurityHeaders",
      {
        comment: `yyekah-storefront-headers-${props.envName}`,
        securityHeadersBehavior: {
          ...commonSecurityHeaders(),
          contentSecurityPolicy: {
            contentSecurityPolicy: STOREFRONT_CSP,
            override: true,
          },
        },
        customHeadersBehavior: {
          customHeaders: [
            {
              header: "Permissions-Policy",
              value:
                'camera=(), microphone=(), geolocation=(), payment=(self "https://api.razorpay.com")',
              override: true,
            },
            ...(props.envName === "prod"
              ? []
              : [
                  {
                    header: "X-Robots-Tag",
                    value: "noindex, nofollow, noarchive",
                    override: true,
                  },
                ]),
          ],
        },
      },
    );

    const consoleHeaders = new cloudfront.ResponseHeadersPolicy(
      this,
      "ConsoleSecurityHeaders",
      {
        comment: `yyekah-console-headers-${props.envName}`,
        securityHeadersBehavior: commonSecurityHeaders(),
        customHeadersBehavior: {
          customHeaders: [
            {
              header: "Permissions-Policy",
              value: "camera=(), microphone=(), geolocation=()",
              override: true,
            },
            {
              header: "X-Robots-Tag",
              value: "noindex, nofollow, noarchive",
              override: true,
            },
          ],
        },
      },
    );

    const storefrontCustom =
      props.certificate && props.storefrontDomainName
        ? {
            certificate: props.certificate,
            domainName: props.storefrontDomainName,
          }
        : undefined;
    const consoleCustom =
      props.certificate && props.consoleDomainName
        ? {
            certificate: props.certificate,
            domainName: props.consoleDomainName,
          }
        : undefined;

    const storefront = staticSite(
      this,
      "Storefront",
      `yyekah-storefront-${props.envName}`,
      rewriteFn,
      storefrontHeaders,
      storefrontCustom,
      props.envName === "prod",
    );
    const consoleSite = staticSite(
      this,
      "Console",
      `yyekah-console-${props.envName}`,
      rewriteFn,
      consoleHeaders,
      consoleCustom,
      props.envName === "prod",
    );

    this.storefrontBucket = storefront.bucket;
    this.storefrontDistribution = storefront.distribution;
    this.consoleBucket = consoleSite.bucket;
    this.consoleDistribution = consoleSite.distribution;

    this.storefrontUrl = props.storefrontDomainName
      ? `https://${props.storefrontDomainName}`
      : `https://${this.storefrontDistribution.distributionDomainName}`;
    this.consoleUrl = props.consoleDomainName
      ? `https://${props.consoleDomainName}`
      : `https://${this.consoleDistribution.distributionDomainName}`;

    new cdk.CfnOutput(this, "StorefrontBucketName", {
      value: this.storefrontBucket.bucketName,
    });
    new cdk.CfnOutput(this, "StorefrontUrl", {
      value: this.storefrontUrl,
    });
    new cdk.CfnOutput(this, "StorefrontCloudFrontDomain", {
      value: this.storefrontDistribution.distributionDomainName,
    });
    new cdk.CfnOutput(this, "StorefrontDistributionId", {
      value: this.storefrontDistribution.distributionId,
    });
    new cdk.CfnOutput(this, "ConsoleBucketName", {
      value: this.consoleBucket.bucketName,
    });
    new cdk.CfnOutput(this, "ConsoleUrl", {
      value: this.consoleUrl,
    });
    new cdk.CfnOutput(this, "ConsoleCloudFrontDomain", {
      value: this.consoleDistribution.distributionDomainName,
    });
    new cdk.CfnOutput(this, "ConsoleDistributionId", {
      value: this.consoleDistribution.distributionId,
    });
  }
}
