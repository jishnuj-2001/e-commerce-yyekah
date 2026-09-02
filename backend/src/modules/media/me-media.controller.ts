import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { Public } from '../../common/auth/public.decorator';
import { CustomerAuthGuard } from '../../common/auth/customer-auth.guard';
import { MediaService } from './media.service';

class CustomerPresignDto {
  @IsString()
  @MaxLength(120)
  contentType!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  filename?: string;
}

@Controller('me/media')
export class MeMediaController {
  constructor(private readonly media: MediaService) {}

  /** Customer upload for review photos (folder locked to reviews/). */
  @Public()
  @UseGuards(CustomerAuthGuard)
  @Post('presign')
  presign(@Body() body: CustomerPresignDto) {
    const ct = body.contentType?.trim().toLowerCase() || '';
    if (!ct.startsWith('image/')) {
      return {
        mock: true as const,
        uploadUrl: null as string | null,
        publicUrl: null as string | null,
        message: 'Only image uploads are allowed',
      };
    }
    return this.media.createPresign({
      contentType: body.contentType,
      folder: 'reviews',
      filename: body.filename,
    });
  }
}
