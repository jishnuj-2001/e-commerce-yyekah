import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ExpenseStatus, LedgerDirection, StaffRole } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import type { AuthUser } from '../../common/auth/current-user.decorator';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { RequirePermission } from '../../common/auth/require-permission.decorator';
import { FinanceService } from './finance.service';

class SubmitExpenseDto {
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  amountPaise!: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}

@Controller('admin/finance')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(StaffRole.OWNER)
@RequirePermission('finance')
export class AdminFinanceController {
  constructor(private readonly finance: FinanceService) {}

  @Get('overview')
  overview(@Query('from') from?: string, @Query('to') to?: string) {
    return this.finance.overview({
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
    });
  }

  @Get('report')
  report(@Query('from') from?: string, @Query('to') to?: string) {
    return this.finance.report({ from, to });
  }

  @Get('ledger')
  ledger(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('direction') direction?: LedgerDirection,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.finance.listEntries({
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
      direction,
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : 50,
    });
  }

  @Get('expenses')
  expenses(
    @Query('status') status?: ExpenseStatus,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.finance.listExpenses({
      status,
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : 50,
    });
  }

  @Post('expenses')
  async submitExpense(
    @Body() body: SubmitExpenseDto,
    @CurrentUser() user: AuthUser,
  ) {
    const staff = await this.finance.resolveStaffUser(user);
    return this.finance.submitExpense({
      title: body.title,
      amountPaise: body.amountPaise,
      note: body.note,
      submittedById: staff.id,
    });
  }

  @Post('expenses/:id/approve')
  async approveExpense(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    const staff = await this.finance.resolveStaffUser(user);
    return this.finance.approveExpense({
      expenseId: id,
      approverId: staff.id,
      createdBy: user.email || user.sub,
    });
  }

  @Post('expenses/:id/reject')
  async rejectExpense(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    const staff = await this.finance.resolveStaffUser(user);
    return this.finance.rejectExpense({
      expenseId: id,
      approverId: staff.id,
    });
  }
}
