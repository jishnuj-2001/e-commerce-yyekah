import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { StaffRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { Public } from '../../common/auth/public.decorator';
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
}

@Controller('interest')
export class InterestController {
  constructor(private readonly interest: InterestService) {}

  @Public()
  @Post()
  create(
    @Body()
    body: {
      email: string;
      productId: string;
      size?: string;
      variantId?: string;
      collectionId?: string;
      note?: string;
    },
  ) {
    return this.interest.create(body);
  }
}
