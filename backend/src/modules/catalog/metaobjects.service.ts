import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';

@Injectable()
export class MetaobjectsService {
  constructor(private readonly prisma: PrismaService) {}

  listDefinitions(all = false) {
    return this.prisma.metaobjectDefinition.findMany({
      where: all ? undefined : { active: true },
      orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
      include: {
        entries: {
          where: all ? undefined : { active: true },
          orderBy: [{ sortOrder: 'asc' }, { title: 'asc' }],
        },
        _count: { select: { entries: true } },
      },
    });
  }

  async createDefinition(data: {
    type: string;
    label: string;
    fieldSchema?: unknown;
    sortOrder?: number;
    active?: boolean;
    facetKey?: string | null;
  }) {
    const type = data.type?.trim().toLowerCase().replace(/\s+/g, '_');
    const label = data.label?.trim();
    if (!type || !label) {
      throw new BadRequestException('type and label required');
    }
    return this.prisma.metaobjectDefinition.create({
      data: {
        type,
        label,
        fieldSchema: (data.fieldSchema ?? null) as Prisma.InputJsonValue,
        sortOrder: data.sortOrder ?? 0,
        active: data.active ?? true,
        facetKey: data.facetKey?.trim() || null,
      },
    });
  }

  async updateDefinition(
    id: string,
    data: {
      label?: string;
      fieldSchema?: unknown;
      sortOrder?: number;
      active?: boolean;
      facetKey?: string | null;
    },
  ) {
    await this.requireDefinition(id);
    return this.prisma.metaobjectDefinition.update({
      where: { id },
      data: {
        ...(data.label !== undefined ? { label: data.label.trim() } : {}),
        ...(data.fieldSchema !== undefined
          ? {
              fieldSchema: data.fieldSchema as Prisma.InputJsonValue,
            }
          : {}),
        ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
        ...(data.active !== undefined ? { active: data.active } : {}),
        ...(data.facetKey !== undefined
          ? { facetKey: data.facetKey?.trim() || null }
          : {}),
      },
    });
  }

  listEntries(definitionId?: string, type?: string, all = false) {
    return this.prisma.metaobject.findMany({
      where: {
        ...(all ? {} : { active: true }),
        ...(definitionId ? { definitionId } : {}),
        ...(type
          ? { definition: { type: type.trim().toLowerCase() } }
          : {}),
      },
      include: { definition: true },
      orderBy: [{ sortOrder: 'asc' }, { title: 'asc' }],
    });
  }

  async createEntry(data: {
    definitionId: string;
    handle: string;
    title: string;
    fieldsJson?: unknown;
    imageUrl?: string | null;
    sortOrder?: number;
    active?: boolean;
  }) {
    await this.requireDefinition(data.definitionId);
    const handle = data.handle
      ?.trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const title = data.title?.trim();
    if (!handle || !title) {
      throw new BadRequestException('handle and title required');
    }
    return this.prisma.metaobject.create({
      data: {
        definitionId: data.definitionId,
        handle,
        title,
        fieldsJson: (data.fieldsJson ?? null) as Prisma.InputJsonValue,
        imageUrl: data.imageUrl || null,
        sortOrder: data.sortOrder ?? 0,
        active: data.active ?? true,
      },
      include: { definition: true },
    });
  }

  async updateEntry(
    id: string,
    data: {
      handle?: string;
      title?: string;
      fieldsJson?: unknown;
      imageUrl?: string | null;
      sortOrder?: number;
      active?: boolean;
    },
  ) {
    await this.requireEntry(id);
    return this.prisma.metaobject.update({
      where: { id },
      data: {
        ...(data.handle !== undefined
          ? {
              handle: data.handle
                .trim()
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-|-$/g, ''),
            }
          : {}),
        ...(data.title !== undefined ? { title: data.title.trim() } : {}),
        ...(data.fieldsJson !== undefined
          ? { fieldsJson: data.fieldsJson as Prisma.InputJsonValue }
          : {}),
        ...(data.imageUrl !== undefined
          ? { imageUrl: data.imageUrl || null }
          : {}),
        ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
        ...(data.active !== undefined ? { active: data.active } : {}),
      },
      include: { definition: true },
    });
  }

  async removeEntry(id: string) {
    await this.requireEntry(id);
    await this.prisma.metaobject.delete({ where: { id } });
    return { ok: true };
  }

  private async requireDefinition(id: string) {
    const row = await this.prisma.metaobjectDefinition.findUnique({
      where: { id },
    });
    if (!row) throw new NotFoundException('Metaobject definition not found');
    return row;
  }

  private async requireEntry(id: string) {
    const row = await this.prisma.metaobject.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Metaobject not found');
    return row;
  }
}
