/**
 * Deploy SES email templates for YYEKAH transactional mail.
 * Usage: npx ts-node scripts/deploy-ses-templates.ts
 */
import {
  SESClient,
  CreateTemplateCommand,
  GetTemplateCommand,
  UpdateTemplateCommand,
} from '@aws-sdk/client-ses';
import { SES_TEMPLATE_SPECS } from '../src/modules/notifications/email-layout';

const region = process.env.AWS_REGION || process.env.COGNITO_REGION || 'ap-south-1';
const client = new SESClient({ region });

function sesCode(err: unknown): string {
  if (!err || typeof err !== 'object') return '';
  const e = err as {
    name?: string;
    Code?: string;
    Error?: { Code?: string };
  };
  return String(e.Error?.Code || e.Code || e.name || '');
}

function isNotFound(err: unknown): boolean {
  return /TemplateDoesNotExist|NotFound/i.test(sesCode(err));
}

function isAlreadyExists(err: unknown): boolean {
  return /AlreadyExists/i.test(sesCode(err));
}

function isThrottle(err: unknown): boolean {
  return /Throttl|SlowDown|TooManyRequests/i.test(sesCode(err));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function send<T>(op: () => Promise<T>): Promise<T> {
  let last: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return await op();
    } catch (err) {
      last = err;
      if (!isThrottle(err) || attempt === 3) throw err;
      await sleep(400 * (attempt + 1));
    }
  }
  throw last;
}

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

  let exists = false;
  try {
    await send(() =>
      client.send(new GetTemplateCommand({ TemplateName: t.name })),
    );
    exists = true;
  } catch (err) {
    if (!isNotFound(err)) throw err;
  }

  if (exists) {
    await send(() => client.send(new UpdateTemplateCommand(input)));
    console.log(`Updated ${t.name}`);
    return;
  }

  try {
    await send(() => client.send(new CreateTemplateCommand(input)));
    console.log(`Created ${t.name}`);
  } catch (createErr) {
    if (!isAlreadyExists(createErr)) throw createErr;
    await send(() => client.send(new UpdateTemplateCommand(input)));
    console.log(`Updated ${t.name}`);
  }
}

async function main() {
  for (const t of SES_TEMPLATE_SPECS) {
    await upsertTemplate(t);
    await sleep(150);
  }
  console.log('SES templates deployed.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
