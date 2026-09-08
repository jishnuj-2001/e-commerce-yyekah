import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { Public } from '../../common/auth/public.decorator';
import { CustomerAuthGuard } from '../../common/auth/customer-auth.guard';
import { CurrentCustomer } from '../../common/auth/current-customer.decorator';
import type { CustomerUser } from '../../common/auth/current-customer.decorator';
import { MediaService } from './media.service';

class CustomerPresignDto {
  @IsString()
  @MaxLength(120)
  contentType!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  filename?: string;

  @IsInt()
  @Min(1)
  @Max(8 * 1024 * 1024)
  contentLength!: number;
}

@Controller('me/media')
export class MeMediaController {
  constructor(private readonly media: MediaService) {}

  /** Customer upload for review photos (folder locked to reviews/). */
  @Public()
  @UseGuards(CustomerAuthGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('presign')
  presign(
    @CurrentCustomer() customer: CustomerUser,
    @Body() body: CustomerPresignDto,
  ) {
    return this.media.createPresign({
      contentType: body.contentType,
      folder: 'reviews',
      filename: body.filename,
      contentLength: body.contentLength,
      role: 'customer',
      actorId: customer.userId,
    });
  }
}
