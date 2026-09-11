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
    const title = result.ok
      ? 'Unsubscribed from YYEKAH offers'
      : 'Unsubscribe link invalid';
    const body = result.ok
      ? 'You will no longer receive YYEKAH offers and collection emails. Order, support, and sign-in codes are unchanged.'
      : 'This unsubscribe link is invalid or expired.';
    res.type('html').send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${title}</title>
</head>
<body style="margin:0;font-family:system-ui,sans-serif;background:#fff;color:#0a0a0a">
  <main style="max-width:32rem;margin:4rem auto;padding:0 1.5rem">
    <p style="letter-spacing:.2em;font-size:11px;text-transform:uppercase;color:#737373">YYEKAH</p>
    <h1 style="font-size:1.5rem;font-weight:500">${title}</h1>
    <p style="line-height:1.5;color:#525252">${body}</p>
  </main>
</body>
</html>`);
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
