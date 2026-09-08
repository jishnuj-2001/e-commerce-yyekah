/**
 * Deploy SES email templates for YYEKAH transactional mail.
 * Usage: npx ts-node scripts/deploy-ses-templates.ts
 */
import {
  SESClient,
  CreateTemplateCommand,
  UpdateTemplateCommand,
} from '@aws-sdk/client-ses';
import { SES_TEMPLATE_SPECS } from '../src/modules/notifications/email-layout';

const region = process.env.AWS_REGION || process.env.COGNITO_REGION || 'ap-south-1';
const client = new SESClient({ region });

async function upsertTemplate(t: {
  name: string;
  subject: string;
  html: string;
  text: string;
}) {
  const input = {
    Template: {
      TemplateName: t.name,
      SubjectPart: t.subject,
      HtmlPart: t.html,
      TextPart: t.text,
    },
  };
  try {
    await client.send(new UpdateTemplateCommand(input));
    console.log(`Updated ${t.name}`);
  } catch {
    await client.send(new CreateTemplateCommand(input));
    console.log(`Created ${t.name}`);
  }
}

async function main() {
  for (const t of SES_TEMPLATE_SPECS) {
    await upsertTemplate(t);
  }
  console.log('SES templates deployed.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
