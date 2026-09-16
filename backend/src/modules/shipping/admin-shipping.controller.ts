import { Body, Controller, Get, Param, Post, Query, Res, UseGuards } from '@nestjs/common';
import { StaffRole } from '@prisma/client';
import type { Response } from 'express';
import { IsString, Length } from 'class-validator';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { RequirePermission } from '../../common/auth/require-permission.decorator';
import { DeliverySimService } from './delivery-sim.service';
import { parseLabelPaper } from './brand-print';
import { ShippingService } from './shipping.service';

class TestPincodeDto {
  @IsString()
  @Length(6, 6)
  pincode!: string;
}

@Controller('admin/shipping')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
@RequirePermission('pick_pack')
export class AdminShippingController {
  constructor(
    private readonly shipping: ShippingService,
    private readonly deliverySim: DeliverySimService,
  ) {}

  @Get('meta')
  meta() {
    return this.shipping.shippingMeta();
  }

  @Get('status')
  status() {
    return this.shipping.providerStatus();
  }

  @Post('test-pincode')
  testPincode(@Body() body: TestPincodeDto) {
    return this.shipping.testPincode(body.pincode);
  }

  @Post('orders/:id/waybill')
  generateWaybill(
    @Param('id') id: string,
    @Body()
    body?: {
      weightG?: number;
      lengthCm?: number;
      widthCm?: number;
      heightCm?: number;
      packId?: string;
      packageType?: string;
      packageTypeCustom?: string;
      plasticPackaging?: boolean;
    },
  ) {
    return this.shipping.generateWaybill(id, body);
  }

  @Post('orders/:id/ready-for-pickup')
  readyForPickup(
    @Param('id') id: string,
    @Body() body?: { packId?: string },
  ) {
    return this.shipping.schedulePickup(id, { packId: body?.packId });
  }

  @Post('orders/:id/cancel-pickup')
  cancelPickup(
    @Param('id') id: string,
    @Body() body?: { packId?: string },
  ) {
    return this.shipping.cancelPickup(id, { packId: body?.packId });
  }

  @Get('orders/:id/shipment')
  shipment(@Param('id') id: string) {
    return this.shipping.getLatestShipment(id);
  }

  @Get('orders/:id/label')
  async label(
    @Param('id') id: string,
    @Query('packId') packId: string | undefined,
    @Query('paper') paper: string | undefined,
    @Res() res: Response,
  ) {
    const label = await this.shipping.printableLabel(
      id,
      packId || null,
      parseLabelPaper(paper),
    );
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${label.filename}"; filename*=UTF-8''${encodeURIComponent(label.filename)}`,
    );
    if (label.kind === 'pdf') {
      res.setHeader('Content-Type', 'application/pdf');
      return res.send(label.bytes);
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.send(label.html);
  }

  @Get('board')
  board() {
    return this.shipping.listBoard();
  }

  @Get('simulations')
  listSims() {
    return this.deliverySim.listActive();
  }

  @Post('simulations/:id/force-next')
  forceNext(@Param('id') id: string) {
    return this.deliverySim.forceNext(id);
  }

  @Post('simulations/:id/force-complete')
  forceComplete(@Param('id') id: string) {
    return this.deliverySim.forceComplete(id);
  }

  @Post('simulations/:id/force-rto')
  forceRto(@Param('id') id: string) {
    return this.deliverySim.forceRto(id);
  }

  @Post('simulations/:id/force-rvp-fail')
  forceRvpFail(@Param('id') id: string) {
    return this.deliverySim.forceRvpFail(id);
  }

  @Get('estimate')
  estimate(
    @Query('toPin') toPin: string,
    @Query('fromPin') fromPin?: string,
    @Query('weightG') weightG?: string,
    @Query('afterDiscountPaise') afterDiscountPaise?: string,
  ) {
    return this.shipping.quoteShipping({
      toPin,
      fromPin: fromPin || null,
      weightG: weightG ? Number(weightG) : undefined,
      afterDiscountPaise: Number(afterDiscountPaise) || 0,
    });
  }

  @Get('orders/:id/track')
  track(@Param('id') id: string) {
    return this.shipping.trackOrder(id);
  }

  @Get('simulations/completed')
  listCompletedSims() {
    return this.deliverySim.listCompleted();
  }

  @Get('simulations/awaiting-pickup')
  listAwaitingPickup() {
    return this.deliverySim.listAwaitingPickup();
  }

  @Get('simulations/:id')
  simDetail(@Param('id') id: string) {
    return this.deliverySim.getRun(id);
  }
}
