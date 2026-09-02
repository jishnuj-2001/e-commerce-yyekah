import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { StaffRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { CustomerAuthGuard } from '../../common/auth/customer-auth.guard';
import {
  CurrentCustomer,
  type CustomerUser,
} from '../../common/auth/current-customer.decorator';
import { BadgesService, InterestService, ModelsService } from './models.service';

@Controller('admin/models')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(StaffRole.OWNER, StaffRole.ADMIN)
export class AdminModelsController {
  constructor(private readonly models: ModelsService) {}

  @Get()
  list() {
    return this.models.list();
  }

  @Post()
  create(@Body() body: Record<string, unknown>) {
    return this.models.create(body as never);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: Record<string, unknown>) {
    return this.models.update(id, body as never);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.models.remove(id);
  }
}

@Controller('admin/badges')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(StaffRole.OWNER, StaffRole.ADMIN)
export class AdminBadgesController {
  constructor(private readonly badges: BadgesService) {}

  @Get()
  async list() {
    await this.badges.ensureDefaults();
    return this.badges.list();
  }

  @Post()
  create(@Body() body: Record<string, unknown>) {
    return this.badges.create(body as never);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: Record<string, unknown>) {
    return this.badges.update(id, body as never);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.badges.remove(id);
  }
}

@Controller('admin/demand')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
export class AdminDemandController {
  constructor(private readonly interest: InterestService) {}

  @Get()
  list() {
    return this.interest.listDemand();
  }

  @Get('summary')
  summary(
    @Query('collectionId') collectionId?: string,
    @Query('sort') sort?: 'interest' | 'revenue' | 'recent',
    @Query('q') q?: string,
  ) {
    return this.interest.listDemandSummary({ collectionId, sort, q });
  }
}

@Controller('interest')
export class InterestController {
  constructor(private readonly interest: InterestService) {}

  @UseGuards(CustomerAuthGuard)
  @Get('mine')
  listMine(
    @CurrentCustomer() customer: CustomerUser,
    @Query('productId') productId?: string,
  ) {
    return this.interest.listForCustomer(
      customer.userId,
      productId?.trim() || undefined,
    );
  }

  @UseGuards(CustomerAuthGuard)
  @Post()
  create(
    @CurrentCustomer() customer: CustomerUser,
    @Body()
    body: {
      productId: string;
      size?: string;
      variantId?: string;
      collectionId?: string;
      note?: string;
    },
  ) {
    return this.interest.createForCustomer(customer.userId, body);
  }
}
