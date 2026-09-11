import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AnnouncementType, StaffRole } from '@prisma/client';
import {
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import type { AuthUser } from '../../common/auth/current-user.decorator';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { RequirePermission } from '../../common/auth/require-permission.decorator';
import { AnnouncementsService } from './announcements.service';

class PreviewDto {
  @IsEnum(AnnouncementType)
  type!: AnnouncementType;

  @IsOptional()
  @IsString()
  couponId?: string;

  @IsOptional()
  @IsString()
  saleWindowId?: string;

  @IsOptional()
  @IsString()
  collectionId?: string;
}

class SendDto {
  @IsEnum(AnnouncementType)
  type!: AnnouncementType;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  subject!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(8000)
  bodyText!: string;

  @IsOptional()
  @IsString()
  couponId?: string | null;

  @IsOptional()
  @IsString()
  saleWindowId?: string | null;

  @IsOptional()
  @IsString()
  collectionId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  ctaLabel?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  ctaHref?: string | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  emails?: string[] | null;
}

@Controller('admin/announcements')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(StaffRole.OWNER, StaffRole.ADMIN)
@RequirePermission('announcements')
export class AdminAnnouncementsController {
  constructor(private readonly announcements: AnnouncementsService) {}

  @Get()
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS, StaffRole.VIEWER)
  list() {
    return this.announcements.listCampaigns();
  }

  @Get('audience')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS, StaffRole.VIEWER)
  audience(
    @Query('emails') emails?: string,
    @Query('couponId') couponId?: string,
  ) {
    const list = emails
      ? emails
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;
    return this.announcements.resolveSendAudience(list, {
      couponId: couponId?.trim() || undefined,
    });
  }

  @Get(':id')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS, StaffRole.VIEWER)
  get(@Param('id') id: string) {
    return this.announcements.getCampaign(id);
  }

  @Post('preview')
  preview(@Body() body: PreviewDto) {
    return this.announcements.previewDefaults(body);
  }

  @Post('send')
  send(@Body() body: SendDto, @CurrentUser() user: AuthUser) {
    return this.announcements.createAndSend({
      ...body,
      createdBy: user.email || user.sub,
    });
  }
}
