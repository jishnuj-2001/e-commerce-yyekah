/**
 * Deploy SES email templates for YYEKAH transactional mail.
 * Usage: npx ts-node scripts/deploy-ses-templates.ts
 */
import {
  SESClient,
  CreateTemplateCommand,
  UpdateTemplateCommand,
} from '@aws-sdk/client-ses';
import { SES_TEMPLATES } from '../src/modules/notifications/email.constants';

const region = process.env.AWS_REGION || process.env.COGNITO_REGION || 'ap-south-1';
const client = new SESClient({ region });

const brandShell = (body: string) =>
  `<html><body style="font-family:system-ui,sans-serif;color:#1a1a1a;line-height:1.5">
  <div style="max-width:560px;margin:0 auto;padding:24px">
    <img src="{{logoUrl}}" alt="YYEKAH" width="120" style="margin-bottom:24px" />
    ${body}
    <p style="margin-top:32px;font-size:12px;color:#6b6560">YYEKAH · yyekah.com</p>
  </div></body></html>`;

const templates = [
  {
    TemplateName: SES_TEMPLATES.ORDER_CONFIRMED,
    SubjectPart: 'Order confirmed · {{orderNumber}}',
    HtmlPart: brandShell(
      `<p>Thank you for your order.</p>
       <p><strong>{{orderNumber}}</strong> · ₹{{totalInr}}</p>
       <p>Track delivery in Account → Orders. Courier SMS goes to your delivery mobile.</p>`,
    ),
    TextPart: 'Order confirmed {{orderNumber}} · ₹{{totalInr}}',
  },
  {
    TemplateName: SES_TEMPLATES.ORDER_CANCELLED,
    SubjectPart: 'Cancelled · {{orderNumber}}',
    HtmlPart: brandShell(
      `<p>Order <strong>{{orderNumber}}</strong> has been cancelled.</p>
       <p>If a refund is due, Finance will email when paid.</p>`,
    ),
    TextPart: 'Cancelled {{orderNumber}}',
  },
  {
    TemplateName: SES_TEMPLATES.EMAIL_OTP,
    SubjectPart: 'Your YYEKAH code',
    HtmlPart: brandShell(
      `<p>Your sign-in code is:</p>
       <p style="font-size:28px;letter-spacing:0.2em"><strong>{{code}}</strong></p>
       <p style="font-size:14px;color:#6b6560">Valid for 10 minutes.</p>`,
    ),
    TextPart: 'Your YYEKAH code is {{code}} (valid 10 minutes).',
  },
  {
    TemplateName: SES_TEMPLATES.SUPPORT_REPLY,
    SubjectPart: 'Re: {{ticketNumber}} · Order {{orderNumber}}',
    HtmlPart: brandShell(
      `<p>Support replied on ticket <strong>{{ticketNumber}}</strong> (order {{orderNumber}}):</p>
       <blockquote style="border-left:3px solid #b08d57;padding-left:12px">{{body}}</blockquote>`,
    ),
    TextPart: 'Support reply on {{ticketNumber}}',
  },
  {
    TemplateName: SES_TEMPLATES.SUPPORT_STATUS,
    SubjectPart: 'Update · {{ticketNumber}}',
    HtmlPart: brandShell(
      `<p>Update on ticket <strong>{{ticketNumber}}</strong> (order {{orderNumber}}):</p>
       <p>{{summary}}</p>`,
    ),
    TextPart: '{{summary}}',
  },
];

async function upsertTemplate(t: {
  TemplateName: string;
  SubjectPart: string;
  HtmlPart: string;
  TextPart: string;
}) {
  const input = {
    Template: {
      TemplateName: t.TemplateName,
      SubjectPart: t.SubjectPart,
      HtmlPart: t.HtmlPart,
      TextPart: t.TextPart,
    },
  };
  try {
    await client.send(new UpdateTemplateCommand(input));
    console.log(`Updated ${t.TemplateName}`);
  } catch {
    await client.send(new CreateTemplateCommand(input));
    console.log(`Created ${t.TemplateName}`);
  }
}

async function main() {
  for (const t of templates) {
    await upsertTemplate(t);
  }
  console.log('SES templates deployed.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
