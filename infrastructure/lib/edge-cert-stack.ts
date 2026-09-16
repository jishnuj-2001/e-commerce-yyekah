import * as cdk from "aws-cdk-lib";
import * as acm from "aws-cdk-lib/aws-certificatemanager";
import { Construct } from "constructs";
import { hostsForEnv, type EnvDomainHosts } from "./domain-hosts";

export interface EdgeCertStackProps extends cdk.StackProps {
  envName: string;
  rootDomain: string;
}

/**
 * ACM certificate in us-east-1 for CloudFront custom domains.
 * DNS validation is manual (Hostinger) — add CNAMEs from ACM console while PENDING_VALIDATION.
 */
export class EdgeCertStack extends cdk.Stack {
  readonly certificate: acm.Certificate;
  readonly hosts: EnvDomainHosts;

  constructor(scope: Construct, id: string, props: EdgeCertStackProps) {
    super(scope, id, props);

    this.hosts = hostsForEnv(props.envName, props.rootDomain);

    this.certificate = new acm.Certificate(this, "CloudFrontCert", {
      domainName: this.hosts.certPrimary,
      subjectAlternativeNames: this.hosts.certSans,
      validation: acm.CertificateValidation.fromDns(),
      certificateName: `yyekah-cf-${props.envName}`,
    });

    new cdk.CfnOutput(this, "CertificateArn", {
      value: this.certificate.certificateArn,
    });
    new cdk.CfnOutput(this, "StorefrontHost", {
      value: this.hosts.storefront,
    });
    new cdk.CfnOutput(this, "ConsoleHost", {
      value: this.hosts.console,
    });
    new cdk.CfnOutput(this, "ApiHost", {
      value: this.hosts.api,
    });
    new cdk.CfnOutput(this, "AssetsHost", {
      value: this.hosts.assets,
    });
    new cdk.CfnOutput(this, "DnsValidationHint", {
      value:
        "ACM console (us-east-1) → certificate → create Hostinger CNAMEs for Domain validation",
    });
  }
}
