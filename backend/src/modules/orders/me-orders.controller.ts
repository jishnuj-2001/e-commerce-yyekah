import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { Public } from '../../common/auth/public.decorator';
import { CustomerAuthGuard } from '../../common/auth/customer-auth.guard';
import { CurrentCustomer } from '../../common/auth/current-customer.decorator';
import type { CustomerUser } from '../../common/auth/current-customer.decorator';
import { OrdersService } from './orders.service';

class CancelOrderDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

@Controller()
export class MeOrdersController {
  constructor(private readonly orders: OrdersService) {}

  /** Full order detail (packs, MRP, address) — auth + ownership required. */
  @Public()
  @UseGuards(CustomerAuthGuard)
  @Get('me/orders/:orderNumber')
  getOrder(
    @CurrentCustomer() customer: CustomerUser,
    @Param('orderNumber') orderNumber: string,
  ) {
    return this.orders.getForCustomer(customer.userId, orderNumber);
  }

  @Public()
  @UseGuards(CustomerAuthGuard)
  @Post('me/orders/:orderNumber/cancel')
  cancelOrder(
    @CurrentCustomer() customer: CustomerUser,
    @Param('orderNumber') orderNumber: string,
    @Body() body: CancelOrderDto,
  ) {
    return this.orders.customerCancelOrder({
      userId: customer.userId,
      orderNumber,
      reason: body.reason,
    });
  }

  @Public()
  @UseGuards(CustomerAuthGuard)
  @Get('me/orders/:orderNumber/invoice')
  async downloadInvoice(
    @CurrentCustomer() customer: CustomerUser,
    @Param('orderNumber') orderNumber: string,
    @Res() res: Response,
  ) {
    const { pdf, filename } = await this.orders.getInvoiceForUser(
      customer.userId,
      orderNumber,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${filename}"`,
    );
    res.setHeader('Content-Length', String(pdf.length));
    return res.send(pdf);
  }
}
