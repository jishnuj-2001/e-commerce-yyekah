import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  GetIdentityVerificationAttributesCommand,
  ListIdentitiesCommand,
  SESClient,
  SendEmailCommand,
  SendRawEmailCommand,
  SendTemplatedEmailCommand,
} from '@aws-sdk/client-ses';

export type SesSendResult = {
  ok: boolean;
  mock: boolean;
  providerId?: string;
  error?: string;
};

@Injectable()
export class SesEmailService {
  private readonly logger = new Logger(SesEmailService.name);
  private client: SESClient | null = null;

  constructor(private readonly config: ConfigService) {}

  resolveTransport(): 'mock' | 'ses' {
    const forced = (this.config.get<string>('EMAIL_TRANSPORT') || '').trim().toLowerCase();
    if (forced === 'mock') return 'mock';
    if (forced === 'ses') return 'ses';
    // Default: mock locally unless SES region set
    const region = (this.config.get<string>('AWS_REGION') || '').trim();
    return region ? 'ses' : 'mock';
  }

  private getClient(): SESClient {
    if (!this.client) {
      const region =
        this.config.get<string>('AWS_REGION') ||
        this.config.get<string>('COGNITO_REGION') ||
        'ap-south-1';
      this.client = new SESClient({ region });
    }
    return this.client;
  }

  parseFromAddress(from: string): { source: string; replyTo?: string[] } {
    const replyTo = (this.config.get<string>('SES_REPLY_TO_SUPPORT') || '').trim();
    const match = /^(.+?)\s*<([^>]+)>$/.exec(from.trim());
    const source = match ? match[2].trim() : from.trim();
    return {
      source,
      replyTo: replyTo ? [replyTo] : undefined,
    };
  }

  async sendTemplated(params: {
    from: string;
    to: string;
    templateName: string;
    templateData: Record<string, string>;
  }): Promise<SesSendResult> {
    if (this.resolveTransport() === 'mock') {
      this.logger.log(
        `[email:mock] template=${params.templateName} To=${params.to}`,
      );
      return { ok: true, mock: true };
    }
    try {
      const { source, replyTo } = this.parseFromAddress(params.from);
      const out = await this.getClient().send(
        new SendTemplatedEmailCommand({
          Source: source,
          Destination: { ToAddresses: [params.to] },
          Template: params.templateName,
          TemplateData: JSON.stringify(params.templateData),
          ReplyToAddresses: replyTo,
        }),
      );
      return { ok: true, mock: false, providerId: out.MessageId };
    } catch (e) {
      const message = (e as Error).message;
      this.logger.warn(`SES templated send failed: ${message}`);
      return { ok: false, mock: false, error: message };
    }
  }

  async sendHtml(params: {
    from: string;
    to: string;
    subject: string;
    html: string;
    text?: string;
  }): Promise<SesSendResult> {
    if (this.resolveTransport() === 'mock') {
      this.logger.log(`[email:mock] To=${params.to} Subject=${params.subject}`);
      return { ok: true, mock: true };
    }
    try {
      const { source, replyTo } = this.parseFromAddress(params.from);
      const out = await this.getClient().send(
        new SendEmailCommand({
          Source: source,
          Destination: { ToAddresses: [params.to] },
          Message: {
            Subject: { Data: params.subject, Charset: 'UTF-8' },
            Body: {
              Html: { Data: params.html, Charset: 'UTF-8' },
              ...(params.text
                ? { Text: { Data: params.text, Charset: 'UTF-8' } }
                : {}),
            },
          },
          ReplyToAddresses: replyTo,
        }),
      );
      return { ok: true, mock: false, providerId: out.MessageId };
    } catch (e) {
      const message = (e as Error).message;
      this.logger.warn(`SES send failed: ${message}`);
      return { ok: false, mock: false, error: message };
    }
  }

  async sendRaw(params: {
    from: string;
    to: string;
    raw: Uint8Array | Buffer;
  }): Promise<SesSendResult> {
    if (this.resolveTransport() === 'mock') {
      this.logger.log(`[email:mock] raw To=${params.to}`);
      return { ok: true, mock: true };
    }
    try {
      const out = await this.getClient().send(
        new SendRawEmailCommand({
          RawMessage: { Data: params.raw },
        }),
      );
      return { ok: true, mock: false, providerId: out.MessageId };
    } catch (e) {
      const message = (e as Error).message;
      this.logger.warn(`SES raw send failed: ${message}`);
      return { ok: false, mock: false, error: message };
    }
  }

  buildMimeMessage(params: {
    from: string;
    to: string;
    subject: string;
    html: string;
    text?: string;
    attachments?: { name: string; contentType: string; data: Buffer }[];
  }): Buffer {
    const { source } = this.parseFromAddress(params.from);
    const replyTo = (this.config.get<string>('SES_REPLY_TO_SUPPORT') || '').trim();
    const boundary = `yyekah_${Date.now()}`;
    const lines: string[] = [
      `From: ${params.from}`,
      `To: ${params.to}`,
      `Subject: ${params.subject}`,
    ];
    if (replyTo) lines.push(`Reply-To: ${replyTo}`);
    lines.push('MIME-Version: 1.0');
    if (!params.attachments?.length) {
      lines.push('Content-Type: text/html; charset=UTF-8');
      lines.push('');
      lines.push(params.html);
      return Buffer.from(lines.join('\r\n'), 'utf8');
    }
    lines.push(`Content-Type: multipart/mixed; boundary="${boundary}"`);
    lines.push('');
    lines.push(`--${boundary}`);
    lines.push('Content-Type: text/html; charset=UTF-8');
    lines.push('');
    lines.push(params.html);
    for (const att of params.attachments.slice(0, 3)) {
      lines.push(`--${boundary}`);
      lines.push(
        `Content-Type: ${att.contentType}; name="${att.name}"`,
      );
      lines.push('Content-Transfer-Encoding: base64');
      lines.push(`Content-Disposition: attachment; filename="${att.name}"`);
      lines.push('');
      lines.push(att.data.toString('base64'));
    }
    lines.push(`--${boundary}--`);
    return Buffer.from(lines.join('\r\n'), 'utf8');
  }

  /** Verified SES mailboxes and domains (empty when mock / SES unreachable). */
  async listVerifiedIdentities(): Promise<string[]> {
    if (this.resolveTransport() !== 'ses') return [];
    try {
      const listed = await this.getClient().send(
        new ListIdentitiesCommand({ MaxItems: 100 }),
      );
      const ids = listed.Identities ?? [];
      if (!ids.length) return [];
      const attrs = await this.getClient().send(
        new GetIdentityVerificationAttributesCommand({ Identities: ids }),
      );
      return ids.filter(
        (id) =>
          attrs.VerificationAttributes?.[id]?.VerificationStatus === 'Success',
      );
    } catch (e) {
      this.logger.warn(
        `SES list identities failed: ${(e as Error).message}`,
      );
      return [];
    }
  }
}
