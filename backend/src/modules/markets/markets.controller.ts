import { Controller, Get, Header } from '@nestjs/common';
import { Public } from '../../common/auth/public.decorator';
import { MarketResolutionService } from './market-resolution.service';

@Controller('markets')
export class MarketsController {
  constructor(private readonly resolution: MarketResolutionService) {}

  @Public()
  @Get()
  @Header(
    'Cache-Control',
    'public, max-age=30, stale-while-revalidate=60',
  )
  listActive() {
    return this.resolution.listActivePublic();
  }
}
