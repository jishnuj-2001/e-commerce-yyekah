import * as cdk from 'aws-cdk-lib';
import * as ses from 'aws-cdk-lib/aws-ses';
import { Construct } from 'constructs';
import { SES_TEMPLATE_SPECS } from '../../backend/src/modules/notifications/email-layout';

export interface SesStackProps extends cdk.StackProps {
  envName: string;
  /** SES sandbox From for dev — creates identity (verify via email link). */
  sandboxEmailIdentity?: string;
  /** When set, verify this domain in SES (DKIM CNAMEs → Hostinger DNS). */
  rootDomain?: string;
}

/**
 * SES identity + the templates already in YyekahSes-* CloudFormation.
 * New SES names must not be added here — CreateTemplate fails if
 * deploy-ses-templates.ts already registered them (AlreadyExists).
 */
const CFN_OWNED_TEMPLATE_IDS = new Set([
  'OrderConfirmed',
  'OrderCancelled',
  'OrderShipped',
  'AuthOtp',
  'EmailOtp',
  'SupportReply',
  'SupportStatus',
]);

export class SesStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: SesStackProps) {
    super(scope, id, props);

    for (const t of SES_TEMPLATE_SPECS) {
      if (!CFN_OWNED_TEMPLATE_IDS.has(t.id)) continue;
      new ses.CfnTemplate(this, t.id, {
        template: {
          templateName: t.name,
          subjectPart: t.subject,
          htmlPart: t.html,
          textPart: t.text,
        },
      });
    }

    const identity = props.sandboxEmailIdentity?.trim();
    if (identity && props.envName !== 'prod') {
      new ses.CfnEmailIdentity(this, 'SandboxEmailIdentity', {
        emailIdentity: identity,
      });
    }

    const root = props.rootDomain?.trim().toLowerCase();
    if (root) {
      const domainId = new ses.EmailIdentity(this, 'RootDomainIdentity', {
        identity: ses.Identity.domain(root),
      });
      domainId.dkimRecords.forEach((rec, i) => {
        new cdk.CfnOutput(this, `DkimCname${i + 1}Name`, {
          value: rec.name,
          description: `Hostinger CNAME name (DKIM ${i + 1})`,
        });
        new cdk.CfnOutput(this, `DkimCname${i + 1}Value`, {
          value: rec.value,
          description: `Hostinger CNAME value (DKIM ${i + 1})`,
        });
      });
      new cdk.CfnOutput(this, 'SesDomainIdentity', {
        value: root,
        description:
          'Add 3 DKIM CNAMEs + SPF/DMARC (see docs/infrastructure/custom-domain-email.md)',
      });
    }

    new cdk.CfnOutput(this, 'SesTemplateCount', {
      value: String(SES_TEMPLATE_SPECS.length),
      description: 'Transactional SES templates (orders, support, auth OTP)',
    });

    if (identity && props.envName !== 'prod') {
      new cdk.CfnOutput(this, 'SesSandboxIdentity', {
        value: identity,
        description: 'Verify this address in SES (check inbox) before sending',
      });
    }
  }
}
