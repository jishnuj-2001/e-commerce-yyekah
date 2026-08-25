import { Controller, Get, Param, Query, Res, UnauthorizedException } from '@nestjs/common';
import type { Response } from 'express';
import { Public } from '../../common/auth/public.decorator';
import { OrdersService } from './orders.service';

@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Public()
  @Get(':orderNumber/invoice')
  async invoice(
    @Param('orderNumber') orderNumber: string,
    @Query('email') email: string | undefined,
    @Res() res: Response,
  ) {
    if (!email?.trim()) {
      throw new UnauthorizedException('Email is required to download this invoice');
    }
    const { pdf, filename } = await this.orders.getInvoicePdf(
      orderNumber,
      email,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${filename}"`,
    );
    res.setHeader('Content-Length', String(pdf.length));
    return res.send(pdf);
  }

  @Public()
  @Get(':orderNumber')
  get(
    @Param('orderNumber') orderNumber: string,
    @Query('email') email?: string,
  ) {
    return this.orders.getByOrderNumber(orderNumber, email);
  }
}
