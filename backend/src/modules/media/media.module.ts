import { Module } from '@nestjs/common';
import { AdminMediaController } from './admin-media.controller';
import { MeMediaController } from './me-media.controller';
import { MediaService } from './media.service';

@Module({
  controllers: [AdminMediaController, MeMediaController],
  providers: [MediaService],
  exports: [MediaService],
})
export class MediaModule {}
