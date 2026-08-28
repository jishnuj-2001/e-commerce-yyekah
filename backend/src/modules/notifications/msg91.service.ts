import {
  BadRequestException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const MSG91_WIDGET_BASE = 'https://control.msg91.com/api/v5/widget';
const MSG91_OTP_BASE = 'https://control.msg91.com/api/v5/otp';

export type Msg91OtpProvider = 'msg91_widget' | 'msg91_template';

/** MSG91 SMS OTP — server-side template API (recommended) or widget fallback. */
@Injectable()
export class Msg91Service {
  private readonly logger = new Logger(Msg91Service.name);

  constructor(private readonly config: ConfigService) {}

  isConfigured(): boolean {
    const authkey = this.config.get<string>('MSG91_AUTH_KEY')?.trim();
    if (!authkey) return false;
    return Boolean(
      this.config.get<string>('MSG91_OTP_TEMPLATE_ID')?.trim() ||
        this.config.get<string>('MSG91_WIDGET_ID')?.trim(),
    );
  }

  /** E.164 +91… → 91XXXXXXXXXX (MSG91 identifier format). */
  static phoneIdentifier(e164: string): string {
    const digits = e164.replace(/\D/g, '');
    if (digits.startsWith('91') && digits.length === 12) return digits;
    if (digits.length === 10) return `91${digits}`;
    return digits;
  }

  async sendOtp(identifier: string): Promise<{
    reqId: string;
    provider: Msg91OtpProvider;
  }> {
    const templateId = this.config.get<string>('MSG91_OTP_TEMPLATE_ID')?.trim();
    if (templateId) {
      await this.sendOtpTemplate(identifier, templateId);
      return { reqId: identifier, provider: 'msg91_template' };
    }

    const widgetId = this.config.get<string>('MSG91_WIDGET_ID')?.trim();
    if (!widgetId) {
      throw new BadRequestException(
        'SMS OTP not configured — set MSG91_OTP_TEMPLATE_ID (server API) or MSG91_WIDGET_ID',
      );
    }

    const data = await this.postWidget('/sendOtpMobile', {
      widgetId,
      identifier,
    });

    const reqId =
      data.reqId ?? data.request_id ?? data.requestId ?? data.requestID;
    if (!reqId) {
      this.logger.warn(`MSG91 sendOtp unexpected body: ${JSON.stringify(data)}`);
      throw new BadRequestException('MSG91 did not return a request id');
    }

    return { reqId: String(reqId), provider: 'msg91_widget' };
  }

  async verifyOtp(
    provider: Msg91OtpProvider | 'msg91' | string | null,
    reqId: string,
    otp: string,
  ): Promise<void> {
    const mode =
      provider === 'msg91_template'
        ? 'template'
        : provider === 'msg91_widget' || provider === 'msg91'
          ? 'widget'
          : this.config.get<string>('MSG91_OTP_TEMPLATE_ID')?.trim()
            ? 'template'
            : 'widget';

    if (mode === 'template') {
      await this.verifyOtpTemplate(reqId, otp);
      return;
    }

    await this.verifyOtpWidget(reqId, otp);
  }

  private async sendOtpTemplate(mobile: string, templateId: string): Promise<void> {
    const qs = new URLSearchParams({
      mobile,
      template_id: templateId,
      otp_length: '6',
    });
    const data = await this.requestOtpApi(`${MSG91_OTP_BASE}?${qs}`, 'POST');
    const type = typeof data.type === 'string' ? data.type.toLowerCase() : '';
    if (type !== 'success') {
      const msg =
        typeof data.message === 'string' ? data.message : 'MSG91 OTP send failed';
      throw new BadRequestException(msg);
    }
  }

  private async verifyOtpTemplate(mobile: string, otp: string): Promise<void> {
    const qs = new URLSearchParams({ mobile, otp: otp.trim() });
    const data = await this.requestOtpApi(
      `${MSG91_OTP_BASE}/verify?${qs}`,
      'GET',
    );
    const message =
      typeof data.message === 'string' ? data.message.toLowerCase() : '';
    if (message.includes('verified')) return;
    const type = typeof data.type === 'string' ? data.type.toLowerCase() : '';
    if (type === 'success') return;
    throw new UnauthorizedException(
      typeof data.message === 'string' ? data.message : 'Incorrect OTP',
    );
  }

  private async verifyOtpWidget(reqId: string, otp: string): Promise<void> {
    const data = await this.postWidget('/verifyOtp', {
      reqId,
      otp: otp.trim(),
    });

    const type = typeof data.type === 'string' ? data.type.toLowerCase() : '';
    if (type === 'success') return;

    const message =
      typeof data.message === 'string' ? data.message : 'Incorrect OTP';
    throw new UnauthorizedException(message);
  }

  private authkey(): string {
    const authkey = this.config.get<string>('MSG91_AUTH_KEY')?.trim();
    if (!authkey) {
      throw new BadRequestException('MSG91_AUTH_KEY not configured');
    }
    return authkey;
  }

  private async requestOtpApi(
    url: string,
    method: 'GET' | 'POST',
  ): Promise<Record<string, unknown>> {
    const res = await fetch(url, {
      method,
      headers: { authkey: this.authkey(), accept: 'application/json' },
    });

    const text = await res.text();
    let data: Record<string, unknown> = {};
    try {
      data = (JSON.parse(text) as Record<string, unknown>) ?? {};
    } catch {
      data = { message: text };
    }

    const type =
      typeof data.type === 'string' ? data.type.toLowerCase() : undefined;
    if (!res.ok || type === 'error') {
      const msg =
        typeof data.message === 'string'
          ? data.message
          : `MSG91 error (${res.status})`;
      throw new BadRequestException(msg);
    }

    return data;
  }

  private async postWidget(
    path: string,
    body: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const res = await fetch(`${MSG91_WIDGET_BASE}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        authkey: this.authkey(),
      },
      body: JSON.stringify(body),
    });

    const text = await res.text();
    let data: Record<string, unknown> = {};
    try {
      data = (JSON.parse(text) as Record<string, unknown>) ?? {};
    } catch {
      data = { message: text };
    }

    const type =
      typeof data.type === 'string' ? data.type.toLowerCase() : undefined;
    if (!res.ok || type === 'error') {
      const msg =
        typeof data.message === 'string'
          ? data.message
          : `MSG91 error (${res.status})`;
      throw new BadRequestException(msg);
    }

    return data;
  }
}
