import {
  Controller,
  Get,
  Header,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { Public } from '../../common/auth/public.decorator';
import { DEFAULT_EMAIL_LOGO_URL } from './email.constants';
import { unsubscribeLandingHtml } from './email-layout';
import { NotificationsService } from './notifications.service';

@Controller('mail')
export class MailPublicController {
  constructor(private readonly notifications: NotificationsService) {}

  @Public()
  @Get('unsubscribe')
  @Header('Cache-Control', 'no-store')
  async unsubscribeGet(
    @Query('token') token: string | undefined,
    @Res() res: Response,
  ) {
    const result = await this.notifications.unsubscribeAnnouncement(
      token || '',
    );
    const logoUrl =
      (process.env.EMAIL_LOGO_URL || '').trim() || DEFAULT_EMAIL_LOGO_URL;
    res
      .type('html')
      .send(unsubscribeLandingHtml({ ok: result.ok, logoUrl }));
  }

  @Public()
  @Post('unsubscribe')
  async unsubscribePost(
    @Query('token') token: string | undefined,
    @Res() res: Response,
  ) {
    await this.notifications.unsubscribeAnnouncement(token || '');
    res.status(200).send('OK');
  }
}
