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

/** Dark/light-safe branded shell — mirrors backend email-layout.ts */
function brandShell(body: string): string {
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="color-scheme" content="light dark" />
  <meta name="supported-color-schemes" content="light dark" />
  <style>
    :root { color-scheme: light dark; }
    @media (prefers-color-scheme: dark) {
      .yy-bg { background:#141210 !important; }
      .yy-card { background:#1c1a17 !important; border-color:#3a342c !important; }
      .yy-ink { color:#f3efe6 !important; }
      .yy-muted { color:#a39a8e !important; }
      .yy-rule { border-color:#3a342c !important; }
      .yy-quote { border-color:#b08d57 !important; }
    }
  </style>
</head>
<body class="yy-bg" style="margin:0;padding:0;background:#f7f3ec">
  <table role="presentation" class="yy-bg" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f3ec">
    <tr>
      <td align="center" style="padding:32px 16px">
        <table role="presentation" class="yy-card" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e5ddd0">
          <tr>
            <td style="padding:28px 28px 8px;text-align:center">
              <img src="{{logoUrl}}" alt="YYEKAH" width="140" style="display:block;max-width:140px;height:auto;margin:0 auto 20px" />
            </td>
          </tr>
          <tr>
            <td class="yy-ink" style="padding:8px 28px 28px;font-family:Georgia,'Times New Roman',serif;font-size:16px;line-height:1.55;color:#1a1a1a">
              ${body}
            </td>
          </tr>
          <tr>
            <td class="yy-muted yy-rule" style="padding:0 28px 24px;font-family:system-ui,-apple-system,sans-serif;font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#6b6560;border-top:1px solid #e5ddd0">
              <p style="margin:16px 0 0">YYEKAH · Indian slow fashion · yyekah.com</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

const SES_TEMPLATE_DEFS = [
  {
    id: 'OrderConfirmed',
    name: 'yyekah-order-confirmed',
    subject: 'Order confirmed · {{orderNumber}}',
    html: brandShell(
      `<p style="margin:0 0 12px">Thank you for your order.</p>
       <p style="margin:0 0 12px"><strong>{{orderNumber}}</strong> · ₹{{totalInr}}</p>
       <p class="yy-muted" style="margin:0;font-size:14px;color:#6b6560">Track delivery in Account → Orders. Courier updates go to your delivery mobile.</p>`,
    ),
    text: 'Order confirmed {{orderNumber}} · ₹{{totalInr}}',
  },
  {
    id: 'OrderCancelled',
    name: 'yyekah-order-cancelled',
    subject: 'Cancelled · {{orderNumber}}',
    html: brandShell(
      `<p style="margin:0 0 12px">Order <strong>{{orderNumber}}</strong> has been cancelled.</p>
       <p class="yy-muted" style="margin:0;font-size:14px;color:#6b6560">If a refund is due, we will email you when it is paid.</p>`,
    ),
    text: 'Cancelled {{orderNumber}}',
  },
  {
    id: 'OrderShipped',
    name: 'yyekah-order-shipped',
    subject: 'Shipped · {{orderNumber}}',
    html: brandShell(
      `<p style="margin:0 0 12px">Your order <strong>{{orderNumber}}</strong> is on its way.</p>
       <p style="margin:0 0 12px">{{trackingLine}}</p>
       <p class="yy-muted" style="margin:0;font-size:14px;color:#6b6560">Track status anytime in Account → Orders.</p>`,
    ),
    text: 'Shipped {{orderNumber}}. {{trackingLine}}',
  },
  {
    id: 'AuthOtp',
    name: 'yyekah-auth-otp',
    subject: 'Your YYEKAH code',
    html: brandShell(
      `<p style="margin:0 0 12px">Your sign-in code is:</p>
       <p style="margin:0;font-size:32px;letter-spacing:0.28em;font-family:system-ui,-apple-system,sans-serif"><strong>{{code}}</strong></p>
       <p class="yy-muted" style="margin:16px 0 0;font-size:14px;color:#6b6560">Valid for 10 minutes. If you did not request this, ignore the email.</p>`,
    ),
    text: 'Your YYEKAH code is {{code}} (valid 10 minutes).',
  },
  {
    // Construct id must stay `EmailOtp` — the live stack already owns yyekah-email-otp.
    id: 'EmailOtp',
    name: 'yyekah-email-otp',
    subject: 'Your YYEKAH code',
    html: brandShell(
      `<p style="margin:0 0 12px">Your sign-in code is:</p>
       <p style="margin:0;font-size:32px;letter-spacing:0.28em;font-family:system-ui,-apple-system,sans-serif"><strong>{{code}}</strong></p>
       <p class="yy-muted" style="margin:16px 0 0;font-size:14px;color:#6b6560">Valid for 10 minutes.</p>`,
    ),
    text: 'Your YYEKAH code is {{code}} (valid 10 minutes).',
  },
  {
    id: 'SupportReply',
    name: 'yyekah-support-reply',
    subject: 'Re: {{ticketNumber}} · Order {{orderNumber}}',
    html: brandShell(
      `<p style="margin:0 0 12px">Support replied on ticket <strong>{{ticketNumber}}</strong> (order {{orderNumber}}):</p>
       <blockquote class="yy-quote" style="margin:0;border-left:3px solid #b08d57;padding-left:12px">{{body}}</blockquote>
       <p class="yy-muted" style="margin:16px 0 0;font-size:14px;color:#6b6560">Reply from your inbox or open Account → Support.</p>`,
    ),
    text: 'Support reply on {{ticketNumber}}: {{body}}',
  },
  {
    id: 'SupportStatus',
    name: 'yyekah-support-status',
    subject: 'Update · {{ticketNumber}}',
    html: brandShell(
      `<p style="margin:0 0 12px">Update on ticket <strong>{{ticketNumber}}</strong> (order {{orderNumber}}):</p>
       <p style="margin:0">{{summary}}</p>`,
    ),
    text: '{{summary}}',
  },
] as const;

/**
 * SES transactional templates + optional sandbox / domain identity.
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
