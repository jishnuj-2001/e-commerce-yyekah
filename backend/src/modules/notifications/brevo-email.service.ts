import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ProviderRuntimeService } from '../providers/provider-runtime.service';

const BREVO_SMTP_URL = 'https://api.brevo.com/v3/smtp/email';
const BREVO_SENDERS_URL = 'https://api.brevo.com/v3/senders';
const BREVO_DOMAINS_URL = 'https://api.brevo.com/v3/senders/domains';

export type EmailTransport = 'mock' | 'brevo';

export type BrevoKeyKind = 'api' | 'smtp' | 'missing' | 'unknown';

export function classifyBrevoKey(raw: string): BrevoKeyKind {
  const k = raw.trim().toLowerCase();
  if (!k || k === 'replace-me') return 'missing';
  if (k.startsWith('xsmtpsib-')) return 'smtp';
  if (k.startsWith('xkeysib-')) return 'api';
  return 'unknown';
}

export function brevoKeyError(kind: BrevoKeyKind): string | null {
  if (kind === 'missing') {
    return 'BREVO_API_KEY is missing. Add an API key (xkeysib-) to backend/.env or secret yyekah/{env}/brevo.';
  }
  if (kind === 'smtp') {
    return 'BREVO_API_KEY is an SMTP key (xsmtpsib-). YYEKAH calls the REST API, not smtp-relay.brevo.com. Create an API key under Settings → SMTP & API → API keys. Do not tick “Create MCP server API key”.';
  }
  return null;
}

export type BrevoSendResult = {
  ok: boolean;
  mock: boolean;
  providerId?: string;
  error?: string;
};

export type BrevoSender = {
  email: string;
  name?: string;
  active: boolean;
};

export type BrevoDomain = {
  domainName: string;
  authenticated: boolean;
  verified: boolean;
};

@Injectable()
export class BrevoEmailService {
  private readonly logger = new Logger(BrevoEmailService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly runtime: ProviderRuntimeService,
  ) {}

  apiKey(): string {
    return (this.config.get<string>('BREVO_API_KEY') || '').trim();
  }

  keyKind(): BrevoKeyKind {
    return classifyBrevoKey(this.apiKey());
  }

  resolveTransport(): EmailTransport {
    const runtime = this.runtime.current().email;
    if (
      !runtime.enabled ||
      runtime.mode === 'paused' ||
      runtime.mode === 'sandbox'
    ) {
      return 'mock';
    }
    const forced = (this.config.get<string>('EMAIL_TRANSPORT') || '')
      .trim()
      .toLowerCase();
    if (forced === 'mock') return 'mock';
    return 'brevo';
  }

  parseFromAddress(from: string): {
    name: string;
    email: string;
    replyTo?: string;
  } {
    const replyTo = (
      this.config.get<string>('EMAIL_REPLY_TO') ||
      this.config.get<string>('SES_REPLY_TO_SUPPORT') ||
      ''
    ).trim();
    const match = /^(.+?)\s*<([^>]+)>$/.exec(from.trim());
    const name = match ? match[1].trim().replace(/^"|"$/g, '') : 'YYEKAH';
    const email = match ? match[2].trim() : from.trim();
    return { name, email, replyTo: replyTo || undefined };
  }

  async sendHtml(params: {
    from: string;
    to: string;
    subject: string;
    html: string;
    text?: string;
    tags?: string[];
    headers?: Record<string, string>;
    attachments?: { name: string; contentType: string; data: Buffer }[];
  }): Promise<BrevoSendResult> {
    await this.runtime.get();
    const runtime = this.runtime.current().email;
    if (!runtime.enabled || runtime.mode === 'paused') {
      return { ok: false, mock: true, error: 'Email provider is paused' };
    }
    if (this.resolveTransport() === 'mock') {
      this.logger.log(`[email:mock] To=${params.to} Subject=${params.subject}`);
      return { ok: true, mock: true };
    }
    await this.runtime.assertEnabled('email');
    const key = this.apiKey();
    const kindError = brevoKeyError(classifyBrevoKey(key));
    if (kindError) {
      this.logger.error(kindError);
      return { ok: false, mock: false, error: kindError };
    }
    try {
      const sender = this.parseFromAddress(params.from);
      const tags = (params.tags ?? [])
        .map((t) => t.trim().slice(0, 50))
        .filter(Boolean)
        .slice(0, 8);
      const body: Record<string, unknown> = {
        sender: { name: sender.name, email: sender.email },
        to: [{ email: params.to }],
        subject: params.subject,
        htmlContent: params.html,
        ...(params.text ? { textContent: params.text } : {}),
        ...(sender.replyTo ? { replyTo: { email: sender.replyTo } } : {}),
        ...(tags.length ? { tags } : {}),
        ...(params.headers && Object.keys(params.headers).length
          ? { headers: params.headers }
          : {}),
      };
      if (params.attachments?.length) {
        body.attachment = params.attachments.slice(0, 3).map((att) => ({
          name: att.name,
          content: att.data.toString('base64'),
        }));
      }
      const res = await fetch(BREVO_SMTP_URL, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'api-key': key,
        },
        body: JSON.stringify(body),
      });
      const json = (await res.json().catch(() => ({}))) as {
        messageId?: string;
        message?: string;
        code?: string;
      };
      if (!res.ok) {
        const message = json.message || `Brevo send failed (${res.status})`;
        this.logger.warn(message);
        return { ok: false, mock: false, error: message };
      }
      return {
        ok: true,
        mock: false,
        providerId: json.messageId,
      };
    } catch (e) {
      const message = (e as Error).message;
      this.logger.warn(`Brevo send failed: ${message}`);
      return { ok: false, mock: false, error: message };
    }
  }

  async listActiveSenders(): Promise<BrevoSender[]> {
    const key = this.apiKey();
    const kind = classifyBrevoKey(key);
    if (kind !== 'api' && kind !== 'unknown') return [];
    try {
      const res = await fetch(`${BREVO_SENDERS_URL}?domain=yyekah.com`, {
        headers: { accept: 'application/json', 'api-key': key },
      });
      if (!res.ok) return [];
      const json = (await res.json()) as {
        senders?: { email?: string; name?: string; active?: boolean }[];
      };
      return (json.senders ?? [])
        .filter((s) => s.email)
        .map((s) => ({
          email: String(s.email).toLowerCase(),
          name: s.name,
          active: s.active !== false,
        }));
    } catch (e) {
      this.logger.warn(`Brevo list senders failed: ${(e as Error).message}`);
      return [];
    }
  }

  async listDomains(): Promise<BrevoDomain[]> {
    const key = this.apiKey();
    const kind = classifyBrevoKey(key);
    if (kind !== 'api' && kind !== 'unknown') return [];
    try {
      const res = await fetch(BREVO_DOMAINS_URL, {
        headers: { accept: 'application/json', 'api-key': key },
      });
      if (!res.ok) return [];
      const json = (await res.json()) as {
        domains?: {
          domain_name?: string;
          authenticated?: boolean;
          verified?: boolean;
        }[];
      };
      return (json.domains ?? [])
        .filter((d) => d.domain_name)
        .map((d) => ({
          domainName: String(d.domain_name).toLowerCase(),
          authenticated: Boolean(d.authenticated),
          verified: Boolean(d.verified),
        }));
    } catch (e) {
      this.logger.warn(`Brevo list domains failed: ${(e as Error).message}`);
      return [];
    }
  }
}
