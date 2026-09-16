import {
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
import { StaffRole } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RequirePermission } from '../../common/auth/require-permission.decorator';
import { MetaobjectsService } from './metaobjects.service';

class FieldSchemaDto {
  @IsString()
  key!: string;

  @IsString()
  label!: string;

  @IsOptional()
  @IsString()
  fieldType?: string;
}

class CreateDefinitionDto {
  @IsString()
  type!: string;

  @IsString()
  label!: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FieldSchemaDto)
  fieldSchema?: FieldSchemaDto[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sortOrder?: number;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @IsString()
  facetKey?: string | null;
}

class UpdateDefinitionDto {
  @IsOptional()
  @IsString()
  label?: string;

  @IsOptional()
  fieldSchema?: unknown;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sortOrder?: number;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @IsString()
  facetKey?: string | null;
}

class CreateEntryDto {
  @IsString()
  definitionId!: string;

  @IsString()
  handle!: string;

  @IsString()
  title!: string;

  @IsOptional()
  fieldsJson?: unknown;

  @IsOptional()
  @IsString()
  imageUrl?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sortOrder?: number;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

class UpdateEntryDto {
  @IsOptional()
  @IsString()
  handle?: string;

  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  fieldsJson?: unknown;

  @IsOptional()
  @IsString()
  imageUrl?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sortOrder?: number;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

@Controller('admin/catalog')
@UseGuards(JwtAuthGuard, RolesGuard)
@RequirePermission('catalog')
@Roles(StaffRole.OWNER, StaffRole.ADMIN)
export class AdminMetaobjectsController {
  constructor(private readonly metaobjects: MetaobjectsService) {}

  @Get('metaobject-definitions')
  listDefinitions(@Query('all') all?: string) {
    return this.metaobjects.listDefinitions(all === '1' || all === 'true');
  }

  @Post('metaobject-definitions/ensure')
  ensureDefinitions() {
    return this.metaobjects.ensureRequiredDefinitions();
  }

  @Post('metaobject-definitions')
  createDefinition(@Body() body: CreateDefinitionDto) {
    return this.metaobjects.createDefinition(body);
  }

  @Patch('metaobject-definitions/:id')
  updateDefinition(
    @Param('id') id: string,
    @Body() body: UpdateDefinitionDto,
  ) {
    return this.metaobjects.updateDefinition(id, body);
  }

  @Get('metaobjects')
  listEntries(
    @Query('definitionId') definitionId?: string,
    @Query('type') type?: string,
    @Query('all') all?: string,
  ) {
    return this.metaobjects.listEntries(
      definitionId,
      type,
      all === '1' || all === 'true',
    );
  }

  @Post('metaobjects')
  createEntry(@Body() body: CreateEntryDto) {
    return this.metaobjects.createEntry(body);
  }

  @Patch('metaobjects/:id')
  updateEntry(@Param('id') id: string, @Body() body: UpdateEntryDto) {
    return this.metaobjects.updateEntry(id, body);
  }

  @Delete('metaobjects/:id')
  removeEntry(@Param('id') id: string) {
    return this.metaobjects.removeEntry(id);
  }
}
