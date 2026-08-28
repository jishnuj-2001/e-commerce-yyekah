import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** SNS SMS stub until India DLT registration is complete. */
@Injectable()
export class SnsSmsService {
  constructor(private readonly config: ConfigService) {}

  isConfigured(): boolean {
    const entity = (this.config.get<string>('SMS_DLT_ENTITY_ID') || '').trim();
    const template = (this.config.get<string>('SMS_DLT_TEMPLATE_ID') || '').trim();
    const sender = (this.config.get<string>('SNS_SENDER_ID') || '').trim();
    return Boolean(entity && template && sender);
  }

  async sendOtp(_phone: string): Promise<{ provider: string; reqId: string }> {
    if (!this.isConfigured()) {
      throw new BadRequestException(
        'SMS OTP requires India DLT setup (SMS_DLT_ENTITY_ID, SMS_DLT_TEMPLATE_ID, SNS_SENDER_ID). Use email OTP for now.',
      );
    }
    throw new BadRequestException('SNS SMS OTP not implemented yet — DLT deferred.');
  }
}
