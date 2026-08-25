import {
  Controller,
  Get,
  Header,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { StaffRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { RequirePermission } from '../../common/auth/require-permission.decorator';
import { ShippingService } from './shipping.service';

@Controller('admin/shipping')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
@RequirePermission('pick_pack')
export class AdminShippingController {
  constructor(private readonly shipping: ShippingService) {}

  @Post('orders/:id/waybill')
  generateWaybill(@Param('id') id: string) {
    return this.shipping.generateWaybill(id);
  }

  @Post('orders/:id/ready-for-pickup')
  readyForPickup(@Param('id') id: string) {
    return this.shipping.schedulePickup(id);
  }

  @Get('orders/:id/shipment')
  shipment(@Param('id') id: string) {
    return this.shipping.getLatestShipment(id);
  }

  @Get('orders/:id/label')
  @Header('Content-Type', 'text/html; charset=utf-8')
  label(@Param('id') id: string) {
    return this.shipping.labelHtml(id);
  }
}
