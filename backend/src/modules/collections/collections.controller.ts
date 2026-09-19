import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CollectionStatus } from '@prisma/client';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RolesGuard } from '../../common/auth/roles.guard';
import { RequirePermission } from '../../common/auth/require-permission.decorator';
import { CollectionsService } from './collections.service';
import { Public } from '../../common/auth/public.decorator';

@Controller('admin/collections')
@UseGuards(JwtAuthGuard, RolesGuard)
@RequirePermission('catalog')
export class AdminCollectionsController {
  constructor(private readonly collections: CollectionsService) {}

  @Get()
  list() {
    return this.collections.listAdmin();
  }

  @Get(':id/preview')
  preview(@Param('id') id: string) {
    return this.collections.getPreviewPublic(id);
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.collections.getAdmin(id);
  }

  @Post()
  create(
    @Body()
    body: {
      title: string;
      slug?: string;
      subtitle?: string | null;
      status?: CollectionStatus;
      periodCode?: string | null;
      previewPath?: string | null;
      publishAt?: string | null;
      featuredOnHome?: boolean;
      coverImageUrl?: string | null;
      heroImageUrl?: string | null;
      sectionsJson?: unknown;
      lookJson?: unknown;
      navLabel?: string | null;
      sortOrder?: number;
      productIds?: string[];
    },
  ) {
    return this.collections.create(body as never);
  }

  @Post(':id/edit-session')
  beginEdit(@Param('id') id: string) {
    return this.collections.beginEditSession(id);
  }

  @Post(':id/draft')
  saveDraft(@Param('id') id: string, @Body() body: Record<string, unknown>) {
    return this.collections.saveDraft(id, body as never);
  }

  @Post(':id/republish')
  republish(
    @Param('id') id: string,
    @Body() body: { status?: CollectionStatus; publishAt?: string | null },
  ) {
    return this.collections.republish(id, body);
  }

  @Post(':id/clear-edit')
  clearEdit(@Param('id') id: string) {
    return this.collections.clearEditSession(id);
  }

  @Post(':id/products/import-csv')
  importCsv(
    @Param('id') id: string,
    @Body() body: { csv?: string },
  ) {
    if (!body?.csv?.trim()) {
      throw new BadRequestException('csv text required');
    }
    return this.collections.importProductsCsv(id, body.csv);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.collections.update(id, body as never);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.collections.remove(id);
  }
}

@Controller('collections')
export class CollectionsController {
  constructor(private readonly collections: CollectionsService) {}

  @Public()
  @Get('featured')
  featured(@Query('market') market?: string) {
    return this.collections.getFeaturedPublic(market?.trim() || undefined);
  }

  @Public()
  @Get()
  list(@Query('market') market?: string) {
    return this.collections.listPublic(market?.trim() || undefined);
  }

  /** Slim banner payload for shop PLP — no products / siblings. */
  @Public()
  @Get(':slug/banner')
  banner(@Param('slug') slug: string) {
    return this.collections.getBannerPublic(slug);
  }

  @Public()
  @Get(':slug')
  bySlug(@Param('slug') slug: string, @Query('market') market?: string) {
    return this.collections.getBySlugPublic(
      slug,
      market?.trim() || undefined,
    );
  }
}
