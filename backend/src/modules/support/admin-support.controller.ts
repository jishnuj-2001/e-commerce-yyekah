import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  InspectDisposition,
  StaffRole,
  SupportTicketCategory,
  SupportTicketStatus,
  SupportTicketType,
  TicketMessageAuthor,
} from '@prisma/client';
import {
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
import { SupportService } from './support.service';
import { CancelWorkflowService } from './cancel-workflow.service';

class ReplyDto {
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  body!: string;

  @IsOptional()
  attachments?: {
    name: string;
    contentType: string;
    dataUrl: string;
  }[];

  @IsOptional()
  sendEmail?: boolean;
}

class RejectDto {
  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  reason!: string;
}

class InspectDto {
  @IsEnum(InspectDisposition)
  disposition!: InspectDisposition;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}

class UpdateStatusDto {
  @IsEnum(SupportTicketStatus)
  status!: SupportTicketStatus;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}

class UpdateStaffRoleDto {
  @IsEnum(StaffRole)
  role!: StaffRole;
}

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AdminSupportController {
  constructor(
    private readonly support: SupportService,
    private readonly cancelWorkflow: CancelWorkflowService,
  ) {}

  @Get('support/tickets')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS, StaffRole.VIEWER)
  @RequirePermission('support')
  list(
    @Query('type') type?: SupportTicketType,
    @Query('status') status?: SupportTicketStatus,
    @Query('category') category?: string,
    @Query('q') q?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('marketId') marketId?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('refundSource') refundSource?: string,
  ) {
    return this.support.listAdmin({
      type,
      status,
      category: category as SupportTicketCategory | undefined,
      q,
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : 30,
      marketId,
      dateFrom,
      dateTo,
      refundSource: refundSource as
        | import('@prisma/client').RefundTicketSource
        | undefined,
    });
  }

  @Get('support/tickets/:id')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS, StaffRole.VIEWER)
  @RequirePermission('support')
  get(@Param('id') id: string) {
    return this.support.getTicket(id);
  }

  @Post('support/tickets/:id/reply')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  @RequirePermission('support')
  async reply(
    @Param('id') id: string,
    @Body() body: ReplyDto,
    @CurrentUser() user: AuthUser,
  ) {
    const staff = await this.support.resolveStaffUser(user);
    return this.support.addMessage({
      ticketId: id,
      body: body.body,
      authorKind: TicketMessageAuthor.STAFF,
      authorUserId: staff.id,
      attachments: body.attachments,
      sendEmail: body.sendEmail !== false,
    });
  }

  @Post('support/tickets/:id/approve-return')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  @RequirePermission('support')
  async approveReturn(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    const staff = await this.support.resolveStaffUser(user);
    return this.support.approveReturn(id, staff.id);
  }

  @Post('support/tickets/:id/reject')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  @RequirePermission('support')
  async reject(
    @Param('id') id: string,
    @Body() body: RejectDto,
    @CurrentUser() user: AuthUser,
  ) {
    const staff = await this.support.resolveStaffUser(user);
    return this.support.rejectTicket(id, body.reason, staff.id);
  }

  @Post('support/tickets/:id/mark-received')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  @RequirePermission('support')
  async markReceived(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    const staff = await this.support.resolveStaffUser(user);
    return this.support.markReceived(id, staff.id);
  }

  @Post('support/tickets/:id/return-label')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  @RequirePermission('support')
  async issueReturnLabel(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    const staff = await this.support.resolveStaffUser(user);
    return this.support.issueReturnLabel(id, staff.id);
  }

  @Post('support/tickets/:id/inspect')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  @RequirePermission('support')
  async inspect(
    @Param('id') id: string,
    @Body() body: InspectDto,
    @CurrentUser() user: AuthUser,
  ) {
    const staff = await this.support.resolveStaffUser(user);
    return this.support.inspectReturn({
      ticketId: id,
      disposition: body.disposition,
      note: body.note,
      staffUserId: staff.id,
    });
  }

  @Post('support/tickets/:id/confirm-cancel')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  @RequirePermission('support')
  async confirmCancel(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    const staff = await this.support.resolveStaffUser(user);
    return this.cancelWorkflow.confirmCancel({
      ticketId: id,
      staffUserId: staff.id,
      staffLabel: user.email || user.sub,
    });
  }

  @Post('support/tickets/:id/approve-refund')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN)
  @RequirePermission('finance')
  async approveRefund(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ) {
    const staff = await this.support.resolveStaffUser(user);
    return this.support.approveRefund({
      ticketId: id,
      staffUserId: staff.id,
      staffLabel: user.email || user.sub,
    });
  }

  @Patch('support/tickets/:id/status')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  @RequirePermission('support')
  async updateStatus(
    @Param('id') id: string,
    @Body() body: UpdateStatusDto,
    @CurrentUser() user: AuthUser,
  ) {
    const staff = await this.support.resolveStaffUser(user);
    return this.support.updateTicketStatus({
      ticketId: id,
      status: body.status,
      note: body.note,
      staffUserId: staff.id,
    });
  }

  @Get('staff')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN)
  listStaff() {
    return this.support.listStaff();
  }

  @Patch('staff/:id/role')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN)
  updateStaffRole(
    @Param('id') id: string,
    @Body() body: UpdateStaffRoleDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.support.updateStaffRole({
      userId: id,
      role: body.role,
      actorRole: user.role,
    });
  }
}
