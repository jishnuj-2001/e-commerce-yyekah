import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CatalogOptionType, ProductQuestionStatus, ProductStatus, StaffRole } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RequirePermission } from '../../common/auth/require-permission.decorator';
import {
  CurrentUser,
  type AuthUser,
} from '../../common/auth/current-user.decorator';
import { AdminCatalogService } from './admin-catalog.service';
import { ProductQuestionsService } from './product-questions.service';

class ImageDto {
  @IsString()
  url!: string;

  @IsOptional()
  @IsString()
  alt?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sortOrder?: number;
}

class VariantDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsOptional()
  @IsString()
  sku?: string;

  @IsString()
  size!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  onHand?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  lowStockAt?: number;
}

class AttributeDto {
  @IsString()
  key!: string;

  @IsArray()
  @IsString({ each: true })
  values!: string[];
}

class ModelLinkDto {
  @IsString()
  modelId!: string;

  @IsOptional()
  @IsString()
  wearingSize?: string | null;

  @IsOptional()
  @IsString()
  fitNote?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sortOrder?: number;
}

class CreateProductDto {
  @IsString()
  slug!: string;

  @IsString()
  name!: string;

  @IsString()
  description!: string;

  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  categories?: string[];

  @IsOptional()
  @IsString()
  collection?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  collections?: string[];

  @IsOptional()
  @IsString()
  occasion?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  occasions?: string[];

  @IsOptional()
  @IsString()
  fabric?: string;

  @IsOptional()
  @IsString()
  color?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  colors?: string[];

  @IsOptional()
  @IsString()
  badge?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  badges?: string[];

  @IsOptional()
  @IsString()
  care?: string;

  @IsOptional()
  measurementsJson?: unknown;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  lookProductIds?: string[];

  @IsOptional()
  @IsBoolean()
  isOriginal?: boolean;

  @IsOptional()
  @IsEnum(ProductStatus)
  status?: ProductStatus;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  pricePaise!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  compareAtPaise?: number;

  @IsOptional()
  @IsString()
  hsnCode?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  gstRateBps?: number;

  @IsOptional()
  shadesJson?: unknown;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ImageDto)
  images?: ImageDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => VariantDto)
  variants?: VariantDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AttributeDto)
  attributes?: AttributeDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ModelLinkDto)
  modelLinks?: ModelLinkDto[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  badgeIds?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  metaobjectIds?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  editionIds?: string[];
}

class UpdateProductDto {
  @IsOptional()
  @IsString()
  slug?: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  categories?: string[];

  @IsOptional()
  @IsString()
  collection?: string | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  collections?: string[];

  @IsOptional()
  @IsString()
  occasion?: string | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  occasions?: string[];

  @IsOptional()
  @IsString()
  fabric?: string | null;

  @IsOptional()
  @IsString()
  color?: string | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  colors?: string[];

  @IsOptional()
  @IsString()
  badge?: string | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  badges?: string[];

  @IsOptional()
  @IsString()
  care?: string | null;

  @IsOptional()
  measurementsJson?: unknown;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  lookProductIds?: string[] | null;

  @IsOptional()
  @IsBoolean()
  isOriginal?: boolean;

  @IsOptional()
  @IsEnum(ProductStatus)
  status?: ProductStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  pricePaise?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  compareAtPaise?: number | null;

  @IsOptional()
  @IsString()
  hsnCode?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  gstRateBps?: number;

  @IsOptional()
  shadesJson?: unknown;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AttributeDto)
  attributes?: AttributeDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ModelLinkDto)
  modelLinks?: ModelLinkDto[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  badgeIds?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  metaobjectIds?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  editionIds?: string[];
}

class SetImagesDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ImageDto)
  images!: ImageDto[];
}

class SaveProductDraftDto extends UpdateProductDto {
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ImageDto)
  imageUrls?: ImageDto[];
}

class CreateOptionDto {
  @IsEnum(CatalogOptionType)
  type!: CatalogOptionType;

  @IsString()
  label!: string;

  @IsOptional()
  @IsString()
  hex?: string;
}

class CreateAttributeDefDto {
  @IsOptional()
  @IsString()
  key?: string;

  @IsString()
  label!: string;

  @IsOptional()
  @IsBoolean()
  multi?: boolean;

  @IsOptional()
  @IsIn(['TEXT', 'SELECT', 'MULTI_SELECT', 'SWATCH', 'BOOLEAN'])
  uiType?: 'TEXT' | 'SELECT' | 'MULTI_SELECT' | 'SWATCH' | 'BOOLEAN';

  @IsOptional()
  @IsString()
  group?: string;

  @IsOptional()
  @IsBoolean()
  filterable?: boolean;

  @IsOptional()
  @IsBoolean()
  facetable?: boolean;

  @IsOptional()
  @IsBoolean()
  showOnPdp?: boolean;

  @IsOptional()
  @IsBoolean()
  showOnCard?: boolean;

  @IsOptional()
  @IsBoolean()
  primaryFacet?: boolean;
}

class UpdateOptionDto {
  @IsOptional()
  @IsString()
  label?: string;

  @IsOptional()
  @IsString()
  hex?: string | null;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sortOrder?: number;
}

class UpdateAttributeDefDto {
  @IsOptional()
  @IsString()
  label?: string;

  @IsOptional()
  @IsBoolean()
  multi?: boolean;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sortOrder?: number;

  @IsOptional()
  @IsIn(['TEXT', 'SELECT', 'MULTI_SELECT', 'SWATCH', 'BOOLEAN'])
  uiType?: 'TEXT' | 'SELECT' | 'MULTI_SELECT' | 'SWATCH' | 'BOOLEAN';

  @IsOptional()
  @IsString()
  group?: string | null;

  @IsOptional()
  @IsBoolean()
  filterable?: boolean;

  @IsOptional()
  @IsBoolean()
  facetable?: boolean;

  @IsOptional()
  @IsBoolean()
  showOnPdp?: boolean;

  @IsOptional()
  @IsBoolean()
  showOnCard?: boolean;

  @IsOptional()
  @IsBoolean()
  primaryFacet?: boolean;
}

class CreateAttributeOptionDto {
  @IsString()
  definitionId!: string;

  @IsString()
  label!: string;

  @IsOptional()
  @IsString()
  value?: string;

  @IsOptional()
  @IsString()
  hex?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sortOrder?: number;
}

class UpdateAttributeOptionDto {
  @IsOptional()
  @IsString()
  label?: string;

  @IsOptional()
  @IsString()
  hex?: string | null;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sortOrder?: number;
}

class MeasurementFieldDto {
  @IsOptional()
  @IsString()
  key?: string;

  @IsString()
  label!: string;
}

class UpdateMeasurementFieldDto {
  @IsOptional()
  @IsString()
  label?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sortOrder?: number;
}

class SizeChartDto {
  @IsString()
  name!: string;

  @IsString()
  unit!: string;

  valuesJson!: unknown;
}

class UpdateSizeChartDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  unit?: string;

  @IsOptional()
  valuesJson?: unknown;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

class BulkStatusDto {
  @IsArray()
  @IsString({ each: true })
  ids!: string[];

  @IsEnum(ProductStatus)
  status!: ProductStatus;
}

class AnswerProductQuestionDto {
  @IsString()
  @MinLength(1)
  body!: string;

  @IsOptional()
  @IsArray()
  attachments?: {
    name: string;
    contentType: string;
    dataUrl: string;
  }[];
}

class ConvertProductQuestionDto {
  @IsString()
  @MinLength(3)
  orderNumber!: string;
}

@Controller('admin/catalog')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(StaffRole.OWNER, StaffRole.ADMIN)
@RequirePermission('catalog')
export class AdminCatalogController {
  constructor(
    private readonly catalog: AdminCatalogService,
    private readonly questions: ProductQuestionsService,
  ) {}

  @RequirePermission('master_data')
  @Get('options')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS, StaffRole.VIEWER)
  listOptions(
    @Query('type') type?: CatalogOptionType,
    @Query('all') all?: string,
  ) {
    return this.catalog.listOptions(type, all === '1' || all === 'true');
  }

  @RequirePermission('master_data')
  @Post('options')
  createOption(@Body() body: CreateOptionDto) {
    return this.catalog.createOption(body);
  }

  @RequirePermission('master_data')
  @Patch('options/:id')
  updateOption(@Param('id') id: string, @Body() body: UpdateOptionDto) {
    return this.catalog.updateOption(id, body);
  }

  @RequirePermission('master_data')
  @Get('attribute-defs')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS, StaffRole.VIEWER)
  listAttributeDefs(@Query('all') all?: string) {
    return this.catalog.listAttributeDefs(all === '1' || all === 'true');
  }

  @RequirePermission('master_data')
  @Post('attribute-defs')
  createAttributeDef(@Body() body: CreateAttributeDefDto) {
    return this.catalog.createAttributeDef(body);
  }

  @RequirePermission('master_data')
  @Patch('attribute-defs/:id')
  updateAttributeDef(
    @Param('id') id: string,
    @Body() body: UpdateAttributeDefDto,
  ) {
    return this.catalog.updateAttributeDef(id, body);
  }

  @RequirePermission('master_data')
  @Get('attribute-defs/:id/options')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS, StaffRole.VIEWER)
  listAttributeOptions(
    @Param('id') id: string,
    @Query('all') all?: string,
  ) {
    return this.catalog.listAttributeOptions(
      id,
      all === '1' || all === 'true',
    );
  }

  @Post('attribute-options')
  createAttributeOption(@Body() body: CreateAttributeOptionDto) {
    return this.catalog.createAttributeOption(body);
  }

  @Patch('attribute-options/:id')
  updateAttributeOption(
    @Param('id') id: string,
    @Body() body: UpdateAttributeOptionDto,
  ) {
    return this.catalog.updateAttributeOption(id, body);
  }

  @RequirePermission('master_data')
  @Post('attributes/backfill')
  backfillAttributes() {
    return this.catalog.backfillAttributesFromProductFields();
  }

  @RequirePermission('master_data')
  @Get('measurement-fields')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS, StaffRole.VIEWER)
  listMeasurementFields(@Query('all') all?: string) {
    return this.catalog.listMeasurementFields(all === '1' || all === 'true');
  }

  @RequirePermission('master_data')
  @Post('measurement-fields')
  createMeasurementField(@Body() body: MeasurementFieldDto) {
    return this.catalog.createMeasurementField(body);
  }

  @RequirePermission('master_data')
  @Patch('measurement-fields/:id')
  updateMeasurementField(
    @Param('id') id: string,
    @Body() body: UpdateMeasurementFieldDto,
  ) {
    return this.catalog.updateMeasurementField(id, body);
  }

  @RequirePermission('master_data')
  @Get('size-charts')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS, StaffRole.VIEWER)
  listSizeCharts(@Query('all') all?: string) {
    return this.catalog.listSizeCharts(all === '1' || all === 'true');
  }

  @RequirePermission('master_data')
  @Post('size-charts')
  createSizeChart(@Body() body: SizeChartDto) {
    return this.catalog.createSizeChart(body);
  }

  @RequirePermission('master_data')
  @Patch('size-charts/:id')
  updateSizeChart(@Param('id') id: string, @Body() body: UpdateSizeChartDto) {
    return this.catalog.updateSizeChart(id, body);
  }

  @Get('products')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS, StaffRole.VIEWER)
  list(
    @Query('status') status?: ProductStatus,
    @Query('q') q?: string,
    @Query('category') category?: string,
    @Query('collection') collection?: string,
    @Query('isOriginal') isOriginal?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('sort') sort?: 'updated' | 'name' | 'price_asc' | 'price_desc',
  ) {
    return this.catalog.list({
      status,
      q,
      category,
      collection,
      isOriginal:
        isOriginal === 'true'
          ? true
          : isOriginal === 'false'
            ? false
            : undefined,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
      sort,
    });
  }

  @Get('reviews')
  @RequirePermission('reviews')
  listReviews(
    @Query('q') q?: string,
    @Query('hidden') hidden?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.catalog.listReviews({
      q,
      hidden:
        hidden === 'true' ? true : hidden === 'false' ? false : undefined,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
    });
  }

  @Patch('reviews/:id')
  @RequirePermission('reviews')
  setReviewHidden(
    @Param('id') id: string,
    @Body() body: { hidden: boolean },
  ) {
    return this.catalog.setReviewHidden(id, Boolean(body.hidden));
  }

  @Get('product-questions')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS, StaffRole.VIEWER)
  listProductQuestions(
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    const parsed =
      status &&
      ['OPEN', 'ANSWERED', 'REJECTED'].includes(status.toUpperCase())
        ? (status.toUpperCase() as ProductQuestionStatus)
        : undefined;
    return this.questions.listAdmin({
      status: parsed,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
    });
  }

  @Post('product-questions/:id/answer')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  async answerProductQuestion(
    @Param('id') id: string,
    @Body() body: AnswerProductQuestionDto,
    @CurrentUser() user: AuthUser,
  ) {
    const staff = await this.questions.resolveStaffUser(user);
    return this.questions.answer(id, {
      body: body.body,
      attachments: body.attachments,
      staffUserId: staff.id,
    });
  }

  @Post('product-questions/:id/reject')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  rejectProductQuestion(@Param('id') id: string) {
    return this.questions.reject(id);
  }

  @Post('product-questions/:id/convert-to-support')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  convertProductQuestion(
    @Param('id') id: string,
    @Body() body: ConvertProductQuestionDto,
  ) {
    return this.questions.convertToSupport(id, body.orderNumber);
  }

  @Post('products/bulk-status')
  bulkStatus(@Body() body: BulkStatusDto) {
    return this.catalog.bulkSetStatus(body.ids, body.status);
  }

  @Get('products/:id')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS, StaffRole.VIEWER)
  get(@Param('id') id: string) {
    return this.catalog.get(id);
  }

  @Post('products')
  create(@Body() body: CreateProductDto) {
    return this.catalog.create(body);
  }

  @Patch('products/:id')
  update(@Param('id') id: string, @Body() body: UpdateProductDto) {
    return this.catalog.update(id, body);
  }

  @Post('products/:id/draft')
  saveDraft(@Param('id') id: string, @Body() body: SaveProductDraftDto) {
    return this.catalog.saveDraft(id, body);
  }

  @Post('products/:id/publish')
  publishDraft(@Param('id') id: string) {
    return this.catalog.publishDraft(id);
  }

  @Post('products/:id/draft/reset')
  resetDraft(@Param('id') id: string) {
    return this.catalog.resetDraft(id);
  }

  @Delete('products/:id')
  hardDelete(@Param('id') id: string) {
    return this.catalog.hardDelete(id);
  }

  @Post('products/:id/variants')
  upsertVariant(@Param('id') id: string, @Body() body: VariantDto) {
    return this.catalog.upsertVariant(id, body);
  }

  @Delete('products/:id/variants/:variantId')
  deleteVariant(
    @Param('id') id: string,
    @Param('variantId') variantId: string,
  ) {
    return this.catalog.deleteVariant(id, variantId);
  }

  @Put('products/:id/images')
  setImages(@Param('id') id: string, @Body() body: SetImagesDto) {
    return this.catalog.setImages(id, body.images);
  }
}
