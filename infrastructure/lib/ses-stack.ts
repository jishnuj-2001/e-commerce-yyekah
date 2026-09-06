import * as cdk from 'aws-cdk-lib';
import * as ses from 'aws-cdk-lib/aws-ses';
import { Construct } from 'constructs';

export interface SesStackProps extends cdk.StackProps {
  envName: string;
  /** SES sandbox From for dev — creates identity (verify via email link). */
  sandboxEmailIdentity?: string;
  /** When set, verify this domain in SES (DKIM CNAMEs → Hostinger DNS). */
  rootDomain?: string;
}

const LOGO_URL =
  'https://d3dkk5ij56181z.cloudfront.net/brand/logo-ink.png';

function brandShell(body: string): string {
  return `<html><body style="font-family:system-ui,sans-serif;color:#1a1a1a;line-height:1.5">
  <div style="max-width:560px;margin:0 auto;padding:24px">
    <img src="{{logoUrl}}" alt="YYEKAH" width="120" style="margin-bottom:24px" />
    ${body}
    <p style="margin-top:32px;font-size:12px;color:#6b6560">YYEKAH · yyekah.com</p>
  </div></body></html>`;
}

const SES_TEMPLATE_DEFS = [
  {
    id: 'OrderConfirmed',
    name: 'yyekah-order-confirmed',
    subject: 'Order confirmed · {{orderNumber}}',
    html: brandShell(
      `<p>Thank you for your order.</p>
       <p><strong>{{orderNumber}}</strong> · ₹{{totalInr}}</p>
       <p>Track delivery in Account → Orders. Courier SMS goes to your delivery mobile.</p>`,
    ),
    text: 'Order confirmed {{orderNumber}} · ₹{{totalInr}}',
  },
  {
    id: 'OrderCancelled',
    name: 'yyekah-order-cancelled',
    subject: 'Cancelled · {{orderNumber}}',
    html: brandShell(
      `<p>Order <strong>{{orderNumber}}</strong> has been cancelled.</p>
       <p>If a refund is due, Finance will email when paid.</p>`,
    ),
    text: 'Cancelled {{orderNumber}}',
  },
  {
    id: 'EmailOtp',
    name: 'yyekah-email-otp',
    subject: 'Your YYEKAH code',
    html: brandShell(
      `<p>Your sign-in code is:</p>
       <p style="font-size:28px;letter-spacing:0.2em"><strong>{{code}}</strong></p>
       <p style="font-size:14px;color:#6b6560">Valid for 10 minutes.</p>`,
    ),
    text: 'Your YYEKAH code is {{code}} (valid 10 minutes).',
  },
  {
    id: 'SupportReply',
    name: 'yyekah-support-reply',
    subject: 'Re: {{ticketNumber}} · Order {{orderNumber}}',
    html: brandShell(
      `<p>Support replied on ticket <strong>{{ticketNumber}}</strong> (order {{orderNumber}}):</p>
       <blockquote style="border-left:3px solid #b08d57;padding-left:12px">{{body}}</blockquote>`,
    ),
    text: 'Support reply on {{ticketNumber}}',
  },
  {
    id: 'SupportStatus',
    name: 'yyekah-support-status',
    subject: 'Update · {{ticketNumber}}',
    html: brandShell(
      `<p>Update on ticket <strong>{{ticketNumber}}</strong> (order {{orderNumber}}):</p>
       <p>{{summary}}</p>`,
    ),
    text: '{{summary}}',
  },
] as const;

/**
 * SES transactional templates + optional sandbox email identity.
 * Deployed with CDK (same as Cognito / ECS) — no manual ts-node step.
 */
export class SesStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: SesStackProps) {
    super(scope, id, props);

    for (const t of SES_TEMPLATE_DEFS) {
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
      // Domain identity — enables From: support@ / orders@ / hello@ after DKIM CNAMEs on Hostinger.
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
      value: String(SES_TEMPLATE_DEFS.length),
      description: 'Transactional SES templates (order, support, legacy OTP)',
    });

    if (identity && props.envName !== 'prod') {
      new cdk.CfnOutput(this, 'SesSandboxIdentity', {
        value: identity,
        description: 'Verify this address in SES (check inbox) before sending',
      });
    }
  }
}
