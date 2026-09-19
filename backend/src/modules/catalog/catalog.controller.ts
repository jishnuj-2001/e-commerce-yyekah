import {
  Controller,
  Get,
  Header,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { CatalogOptionType } from '@prisma/client';
import type { Request } from 'express';
import { Public } from '../../common/auth/public.decorator';
import { OptionalCustomerAuthGuard } from '../../common/auth/optional-customer-auth.guard';
import { CurrentCustomer } from '../../common/auth/current-customer.decorator';
import type { CustomerUser } from '../../common/auth/current-customer.decorator';
import { CatalogService } from './catalog.service';
import { ProductQuestionsService } from './product-questions.service';

function parseBool(v?: string): boolean | undefined {
  if (v == null || v === '') return undefined;
  const s = v.trim().toLowerCase();
  if (s === 'true' || s === '1' || s === 'yes') return true;
  if (s === 'false' || s === '0' || s === 'no') return false;
  return undefined;
}

function parseOfferQuery(v?: string): {
  onOffer?: boolean;
  offerCode?: string;
} {
  if (v == null || v === '') return {};
  const bool = parseBool(v);
  if (bool !== undefined) return { onOffer: bool };
  return { offerCode: v.trim() };
}

/** Parse attr.<key>=value (repeatable) from the query string. */
function parseAttrQuery(
  query: Request['query'],
): Record<string, string[]> | undefined {
  const attrs: Record<string, string[]> = {};
  for (const [rawKey, rawVal] of Object.entries(query)) {
    if (!rawKey.startsWith('attr.')) continue;
    const key = rawKey.slice(5).trim();
    if (!key) continue;
    const parts = Array.isArray(rawVal) ? rawVal : [rawVal];
    for (const part of parts) {
      if (typeof part !== 'string' || !part.trim()) continue;
      if (!attrs[key]) attrs[key] = [];
      attrs[key].push(part.trim());
    }
  }
  return Object.keys(attrs).length ? attrs : undefined;
}

@Controller('catalog')
export class CatalogController {
  constructor(
    private readonly catalog: CatalogService,
    private readonly questions: ProductQuestionsService,
  ) {}

  @Public()
  @Get('facet-schema')
  @Header('Cache-Control', 'public, max-age=30, stale-while-revalidate=60')
  facetSchema() {
    return this.catalog.facetSchema();
  }

  @Public()
  @Get('products')
  list(
    @Req() req: Request,
    @Query('category') category?: string,
    @Query('collection') collection?: string,
    @Query('occasion') occasion?: string,
    @Query('badge') badge?: string,
    @Query('q') q?: string,
    @Query('size') size?: string,
    @Query('color') color?: string,
    @Query('fabric') fabric?: string,
    @Query('priceMin') priceMin?: string,
    @Query('priceMax') priceMax?: string,
    @Query('isOriginal') isOriginal?: string,
    @Query('offer') offer?: string,
    @Query('sort')
    sort?: 'newest' | 'price_asc' | 'price_desc' | 'name' | 'featured',
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('market') market?: string,
  ) {
    return this.catalog.listPublished({
      category,
      collection,
      occasion,
      badge,
      q,
      size,
      color,
      fabric,
      attrs: parseAttrQuery(req.query),
      priceMin:
        priceMin != null && priceMin !== '' ? Number(priceMin) : undefined,
      priceMax:
        priceMax != null && priceMax !== '' ? Number(priceMax) : undefined,
      isOriginal: parseBool(isOriginal),
      ...parseOfferQuery(offer),
      sort,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
      market: market?.trim() || undefined,
    });
  }

  @Public()
  @Get('options')
  options(@Query('type') type?: CatalogOptionType) {
    return this.catalog.listOptions(type);
  }

  @Public()
  @Get('products/:idOrSlug/reviews')
  reviews(@Param('idOrSlug') idOrSlug: string) {
    return this.catalog.listReviews(idOrSlug);
  }

  @Public()
  @UseGuards(OptionalCustomerAuthGuard)
  @Get('products/:idOrSlug/questions')
  productQuestions(
    @Param('idOrSlug') idOrSlug: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @CurrentCustomer() customer?: CustomerUser,
  ) {
    return this.questions.listPublic(idOrSlug, {
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
      viewerUserId: customer?.userId,
    });
  }

  @Public()
  @Get('products/:idOrSlug/related')
  related(
    @Param('idOrSlug') idOrSlug: string,
    @Query('limit') limit?: string,
    @Query('market') market?: string,
  ) {
    return this.catalog.related(
      idOrSlug,
      limit ? Number(limit) : 4,
      market?.trim() || undefined,
    );
  }

  @Public()
  @Get('products/:idOrSlug/look')
  look(
    @Param('idOrSlug') idOrSlug: string,
    @Query('limit') limit?: string,
    @Query('market') market?: string,
  ) {
    return this.catalog.completeTheLook(
      idOrSlug,
      limit ? Number(limit) : 6,
      market?.trim() || undefined,
    );
  }

  @Public()
  @Get('products/:idOrSlug')
  one(@Param('idOrSlug') idOrSlug: string, @Query('market') market?: string) {
    return this.catalog.getByIdOrSlug(idOrSlug, market?.trim() || undefined);
  }
}
