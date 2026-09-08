import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ExpenseCategory,
  ExpenseStatus,
  LedgerDirection,
} from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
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

  @IsOptional()
  @IsEnum(ExpenseCategory)
  category?: ExpenseCategory;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  vendorName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  vendorGstin?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  billNumber?: string;

  @IsOptional()
  @IsString()
  billDate?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  taxablePaise?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  cgstPaise?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sgstPaise?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  igstPaise?: number;

  @IsOptional()
  @IsBoolean()
  itcEligible?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  billUrl?: string;
}

class BankDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  label!: string;

  @IsOptional()
  @IsString()
  bankName?: string;

  @IsOptional()
  @IsString()
  accountLast4?: string;

  @IsOptional()
  @IsString()
  ifsc?: string;

  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

class SettlementDto {
  @IsString()
  @MinLength(3)
  razorpaySettlementId!: string;

  @Type(() => Number)
  @IsInt()
  amountPaise!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  feesPaise?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  taxPaise?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  refundsPaise?: number;

  @IsOptional()
  @IsString()
  settledAt?: string;

  @IsOptional()
  @IsString()
  utr?: string;

  @IsOptional()
  @IsString()
  bankAccountId?: string;

  @IsOptional()
  @IsBoolean()
  match?: boolean;

  @IsOptional()
  @IsString()
  notes?: string;
}

@Controller('admin/finance')
@UseGuards(JwtAuthGuard, RolesGuard)
@RequirePermission('finance')
export class AdminFinanceController {
  constructor(private readonly finance: FinanceService) {}

  @Get('overview')
  overview(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('marketId') marketId?: string,
  ) {
    return this.finance.overview({
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
      marketId: marketId || undefined,
    });
  }

  @Get('money-mesh')
  moneyMesh(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('marketId') marketId?: string,
  ) {
    return this.finance.moneyMeshOverview({
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
      marketId: marketId || undefined,
    });
  }

  @Get('report')
  report(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('marketId') marketId?: string,
  ) {
    return this.finance.report({ from, to, marketId: marketId || undefined });
  }

  @Get('payments')
  payments(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('marketId') marketId?: string,
  ) {
    return this.finance.listPayments({
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : 50,
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
      marketId: marketId || undefined,
    });
  }

  @Get('banks')
  banks() {
    return this.finance.listBanks();
  }

  @Post('banks')
  upsertBank(@Body() body: BankDto) {
    return this.finance.upsertBank(body);
  }

  @Get('settlements')
  settlements(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('marketId') marketId?: string,
  ) {
    return this.finance.listSettlements({
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : 50,
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
      marketId: marketId || undefined,
    });
  }

  @Post('settlements/sync')
  syncSettlements(@Query('from') from?: string, @Query('to') to?: string) {
    return this.finance.syncSettlementsFromRazorpay({
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
    });
  }

  @Post('settlements')
  upsertSettlement(@Body() body: SettlementDto) {
    return this.finance.upsertSettlement({
      ...body,
      settledAt: body.settledAt ? new Date(body.settledAt) : null,
    });
  }

  @Post('settlements/:id/match')
  matchSettlement(
    @Param('id') id: string,
    @Body() body: { utr?: string; bankAccountId?: string },
  ) {
    return this.finance.matchSettlement({
      id,
      utr: body.utr,
      bankAccountId: body.bankAccountId,
    });
  }

  @Get('credit-notes')
  creditNotes(
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.finance.listCreditNotes({
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : 50,
    });
  }

  @Get('ledger')
  ledger(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('direction') direction?: LedgerDirection,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('marketId') marketId?: string,
  ) {
    return this.finance.listEntries({
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
      direction,
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : 50,
      marketId: marketId || undefined,
    });
  }

  @Get('expenses')
  expenses(
    @Query('status') status?: ExpenseStatus,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('marketId') marketId?: string,
  ) {
    return this.finance.listExpenses({
      status,
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : 50,
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
      marketId: marketId || undefined,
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
      category: body.category,
      vendorName: body.vendorName,
      vendorGstin: body.vendorGstin,
      billNumber: body.billNumber,
      billDate: body.billDate ? new Date(body.billDate) : null,
      taxablePaise: body.taxablePaise,
      cgstPaise: body.cgstPaise,
      sgstPaise: body.sgstPaise,
      igstPaise: body.igstPaise,
      itcEligible: body.itcEligible,
      billUrl: body.billUrl,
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
      createdBy: user.email ?? user.sub,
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
