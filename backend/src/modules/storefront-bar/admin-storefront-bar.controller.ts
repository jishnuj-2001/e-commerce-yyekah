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
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
} from 'class-validator';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { RequirePermission } from '../../common/auth/require-permission.decorator';
import { StorefrontBarService } from './storefront-bar.service';

class StorefrontAnnouncementDto {
  @IsString()
  text!: string;

  @IsOptional()
  @IsString()
  link?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  priority?: number;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @IsString()
  startsAt?: string | null;

  @IsOptional()
  @IsString()
  endsAt?: string | null;
}

@Controller('admin/storefront-announcements')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(StaffRole.OWNER, StaffRole.ADMIN)
@RequirePermission('settings.store')
export class AdminStorefrontBarController {
  constructor(private readonly bar: StorefrontBarService) {}

  @Get()
  list() {
    return this.bar.adminList();
  }

  @Get('preview')
  preview() {
    return this.bar.adminPreview();
  }

  @Post()
  create(@Body() body: StorefrontAnnouncementDto) {
    return this.bar.adminCreate(body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: StorefrontAnnouncementDto) {
    return this.bar.adminUpdate(id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.bar.adminDelete(id);
  }
}
