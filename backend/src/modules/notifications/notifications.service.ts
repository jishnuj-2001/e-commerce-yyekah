import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type SendEmailResult = {
  ok: boolean;
  mock: boolean;
  error?: string;
};

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(private readonly config: ConfigService) {}

  async sendEmail(params: {
    to: string;
    subject: string;
    html: string;
    text?: string;
  }): Promise<SendEmailResult> {
    const email = params.to?.trim().toLowerCase();
    if (!email || !email.includes('@')) {
      return { ok: false, mock: true, error: 'Invalid email address' };
    }

    const apiKey = this.config.get<string>('RESEND_API_KEY');
    const from =
      this.config.get<string>('EMAIL_FROM') || 'YYEKAH <orders@yyekah.local>';

    if (!apiKey) {
      this.logger.log(
        `[email:dev] To=${email} Subject=${params.subject}`,
      );
      return { ok: true, mock: true };
    }

    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [email],
          subject: params.subject,
          html: params.html,
          text: params.text,
        }),
      });
      if (!res.ok) {
        const text = await res.text();
        this.logger.warn(`Resend failed: ${res.status} ${text}`);
        return {
          ok: false,
          mock: false,
          error: `Resend ${res.status}: ${text.slice(0, 200)}`,
        };
      }
      return { ok: true, mock: false };
    } catch (err) {
      const message = (err as Error).message;
      this.logger.warn(`Resend error: ${message}`);
      return { ok: false, mock: false, error: message };
    }
  }

  async sendOrderConfirmation(params: {
    email: string;
    orderNumber: string;
    totalPaise: number;
  }): Promise<void> {
    const totalInr = (params.totalPaise / 100).toFixed(2);
    await this.sendEmail({
      to: params.email,
      subject: `Order confirmed · ${params.orderNumber}`,
      html: `
        <p>Thank you for your order.</p>
        <p><strong>${params.orderNumber}</strong> · ₹${totalInr}</p>
        <p>We'll email again when it ships.</p>
        <p>— YYEKAH</p>
      `,
    });
  }

  async sendSupportReply(params: {
    to: string;
    ticketNumber: string;
    orderNumber: string;
    body: string;
  }): Promise<SendEmailResult> {
    const escaped = params.body
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\n/g, '<br/>');
    return this.sendEmail({
      to: params.to,
      subject: `Re: ${params.ticketNumber} · Order ${params.orderNumber}`,
      html: `
        <p>YYEKAH Support replied on ticket <strong>${params.ticketNumber}</strong>
        (order ${params.orderNumber}):</p>
        <blockquote style="border-left:3px solid #c4a484;padding-left:12px;color:#333">
          ${escaped}
        </blockquote>
        <p>You can reply from your Account → Support thread.</p>
        <p>— YYEKAH</p>
      `,
      text: params.body,
    });
  }

  async sendSupportStatus(params: {
    to: string;
    ticketNumber: string;
    orderNumber: string;
    summary: string;
  }): Promise<SendEmailResult> {
    return this.sendEmail({
      to: params.to,
      subject: `Update · ${params.ticketNumber}`,
      html: `
        <p>Update on ticket <strong>${params.ticketNumber}</strong>
        (order ${params.orderNumber}):</p>
        <p>${params.summary}</p>
        <p>— YYEKAH</p>
      `,
      text: params.summary,
    });
  }

  async sendAnnouncement(params: {
    to: string;
    subject: string;
    bodyText: string;
  }): Promise<SendEmailResult> {
    const escaped = params.bodyText
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\n/g, '<br/>');
    return this.sendEmail({
      to: params.to,
      subject: params.subject,
      html: `
        <div style="font-family:Georgia,serif;color:#1a1a1a">
          <p style="letter-spacing:0.2em;font-size:11px;text-transform:uppercase;color:#b08d57">YYEKAH</p>
          <div style="margin-top:16px;line-height:1.55">${escaped}</div>
          <p style="margin-top:24px;font-size:12px;color:#777">
            You're receiving this because announcement emails are on in your account settings.
          </p>
        </div>
      `,
      text: params.bodyText,
    });
  }
}
