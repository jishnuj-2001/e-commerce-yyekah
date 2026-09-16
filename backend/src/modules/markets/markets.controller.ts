import { Controller, Get } from '@nestjs/common';
import { Public } from '../../common/auth/public.decorator';
import { MarketResolutionService } from './market-resolution.service';

@Controller('markets')
export class MarketsController {
  constructor(private readonly resolution: MarketResolutionService) {}

  @Public()
  @Get()
  listActive() {
    return this.resolution.listActivePublic();
  }
}
