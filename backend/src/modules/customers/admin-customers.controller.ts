import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { StaffRole } from '@prisma/client';
import { IsString, MinLength } from 'class-validator';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import type { AuthUser } from '../../common/auth/current-user.decorator';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { RequirePermission } from '../../common/auth/require-permission.decorator';
import { CustomersService } from './customers.service';

class NoteDto {
  @IsString()
  @MinLength(1)
  note!: string;
}

@Controller('admin/customers')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS, StaffRole.VIEWER)
@RequirePermission('customers')
export class AdminCustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  list(
    @Query('q') q?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('sort') sort?: 'recent' | 'spent' | 'orders',
  ) {
    return this.customers.list({
      q,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
      sort,
    });
  }

  @Get(':email')
  get(@Param('email') email: string) {
    return this.customers.get(decodeURIComponent(email));
  }

  @Post(':email/notes')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  addNote(
    @Param('email') email: string,
    @Body() body: NoteDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.customers.addNote(
      decodeURIComponent(email),
      body.note,
      user.email || user.sub,
    );
  }

  @Post(':email/otp-reset')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN)
  resetOtp(@Param('email') email: string) {
    return this.customers.resetOtp(decodeURIComponent(email));
  }
}
