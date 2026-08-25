import {
  Body,
  Controller,
  Get,
  Put,
  UseGuards,
} from '@nestjs/common';
import { StaffRole } from '@prisma/client';
import { IsOptional, IsString } from 'class-validator';
import { Public } from '../../common/auth/public.decorator';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { RequirePermission } from '../../common/auth/require-permission.decorator';
import { ContentService } from './content.service';

class UpsertDto {
  @IsString()
  key!: string;

  @IsString()
  value!: string;
}

class BulkDto {
  @IsOptional()
  entries?: { key: string; value: string }[];
}

@Controller()
export class ContentController {
  constructor(private readonly content: ContentService) {}

  @Public()
  @Get('content')
  async publicContent() {
    await this.content.ensureDefaults();
    return this.content.getMap();
  }

  @Get('admin/content')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.OWNER, StaffRole.ADMIN)
  @RequirePermission('content')
  async adminList() {
    await this.content.ensureDefaults();
    return this.content.list();
  }

  @Put('admin/content')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.OWNER, StaffRole.ADMIN)
  @RequirePermission('content')
  async upsert(@Body() body: UpsertDto) {
    return this.content.upsert(body.key, body.value);
  }

  @Put('admin/content/bulk')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.OWNER, StaffRole.ADMIN)
  @RequirePermission('content')
  async bulk(@Body() body: BulkDto) {
    const results = [];
    for (const e of body.entries || []) {
      results.push(await this.content.upsert(e.key, e.value));
    }
    return results;
  }
}
