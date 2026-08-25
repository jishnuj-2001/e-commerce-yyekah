import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';

import { StaffRole } from '@prisma/client';

import { IsOptional, IsString } from 'class-validator';

import { Roles } from '../../common/auth/roles.decorator';

import { RolesGuard } from '../../common/auth/roles.guard';
import { RequirePermission } from '../../common/auth/require-permission.decorator';

import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';

import { MediaService } from './media.service';



class PresignDto {

  @IsString()

  contentType!: string;



  @IsOptional()

  @IsString()

  folder?: string;



  @IsOptional()

  @IsString()

  filename?: string;

}



@Controller('admin/media')

@UseGuards(JwtAuthGuard, RolesGuard)

@Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)

@RequirePermission('media')
export class AdminMediaController {

  constructor(private readonly media: MediaService) {}



  @Get()

  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS, StaffRole.VIEWER)

  list(@Query('prefix') prefix?: string, @Query('limit') limit?: string) {

    return this.media.list({

      prefix,

      limit: limit ? Number(limit) : undefined,

    });

  }



  @Post('presign')

  presign(@Body() body: PresignDto) {

    return this.media.createPresign(body);

  }

}


