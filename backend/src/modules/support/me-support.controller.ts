import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ReturnReason,
  SupportTicketCategory,
  SupportTicketType,
} from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  ArrayMaxSize,
  ArrayMinSize,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../common/auth/public.decorator';
import { CustomerAuthGuard } from '../../common/auth/customer-auth.guard';
import { CurrentCustomer } from '../../common/auth/current-customer.decorator';
import type { CustomerUser } from '../../common/auth/current-customer.decorator';
import { SupportService } from './support.service';
import { CUSTOMER_IMAGE_MAX_COUNT } from '../../common/http/customer-upload';

class AttachmentDto {
  @IsString()
  @MaxLength(120)
  name!: string;

  @IsString()
  @MaxLength(80)
  contentType!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  url?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  dataUrl?: string;
}

class ReturnItemDto {
  @IsString()
  orderItemId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity!: number;
}

class CreateTicketDto {
  @IsEnum(SupportTicketType)
  type!: SupportTicketType;

  @IsOptional()
  @IsEnum(SupportTicketCategory)
  category?: SupportTicketCategory;

  @IsOptional()
  @IsEnum(ReturnReason)
  returnReason?: ReturnReason;

  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  message!: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ReturnItemDto)
  items?: ReturnItemDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(CUSTOMER_IMAGE_MAX_COUNT)
  @ValidateNested({ each: true })
  @Type(() => AttachmentDto)
  attachments?: AttachmentDto[];
}

class SelfShipTrackingDto {
  @IsString()
  @MinLength(5)
  @MaxLength(64)
  trackingNumber!: string;
}

@Controller()
export class MeSupportController {
  constructor(private readonly support: SupportService) {}

  @Public()
  @UseGuards(CustomerAuthGuard)
  @Get('me/support/tickets')
  listMine(@CurrentCustomer() customer: CustomerUser) {
    return this.support.listForCustomer(customer.userId);
  }

  @Public()
  @UseGuards(CustomerAuthGuard)
  @Get('me/orders/:orderNumber/eligibility')
  eligibility(
    @CurrentCustomer() customer: CustomerUser,
    @Param('orderNumber') orderNumber: string,
  ) {
    return this.support.returnEligibility(customer.userId, orderNumber);
  }

  @Public()
  @UseGuards(CustomerAuthGuard)
  @Get('me/orders/:orderNumber/support')
  listForOrder(
    @CurrentCustomer() customer: CustomerUser,
    @Param('orderNumber') orderNumber: string,
  ) {
    return this.support.listForCustomer(customer.userId, orderNumber);
  }

  @Public()
  @UseGuards(CustomerAuthGuard)
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @Post('me/orders/:orderNumber/support')
  create(
    @CurrentCustomer() customer: CustomerUser,
    @Param('orderNumber') orderNumber: string,
    @Body() body: CreateTicketDto,
  ) {
    if (body.type === SupportTicketType.RETURN) {
      const lines = (body.items ?? []).filter((l) => l.quantity >= 1);
      if (!lines.length) {
        throw new BadRequestException('Select at least one item to return');
      }
    }
    return this.support.createCustomerTicket({
      userId: customer.userId,
      orderNumber,
      type: body.type,
      category: body.category,
      returnReason: body.returnReason,
      message: body.message,
      items: body.items,
      attachments: body.attachments,
    });
  }

  @Public()
  @UseGuards(CustomerAuthGuard)
  @Post('me/support/tickets/:id/cancel-return')
  cancelReturn(
    @CurrentCustomer() customer: CustomerUser,
    @Param('id') id: string,
  ) {
    return this.support.cancelReturnByCustomer({
      userId: customer.userId,
      ticketId: id,
    });
  }

  @Public()
  @UseGuards(CustomerAuthGuard)
  @Post('me/support/tickets/:id/reply')
  reply() {
    throw new BadRequestException(
      'Follow up by email — we send updates to your verified address.',
    );
  }

  @Public()
  @UseGuards(CustomerAuthGuard)
  @Post('me/support/tickets/:id/self-ship-tracking')
  selfShipTracking(
    @CurrentCustomer() customer: CustomerUser,
    @Param('id') id: string,
    @Body() body: SelfShipTrackingDto,
  ) {
    return this.support.submitSelfShipTracking({
      userId: customer.userId,
      ticketId: id,
      trackingNumber: body.trackingNumber,
    });
  }
}
