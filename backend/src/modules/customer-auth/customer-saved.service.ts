import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CatalogService } from '../catalog/catalog.service';

export type SavedCartLine = {
  productId: string;
  size: string;
  quantity: number;
};

@Injectable()
export class CustomerSavedService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogService,
  ) {}

  async getWishlist(userId: string) {
    const rows = await this.prisma.wishlistItem.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
    const productIds = rows.map((r) => r.productId);
    const products = await this.catalog.findPublishedByIds(productIds);
    const order = new Map(productIds.map((id, i) => [id, i]));
    products.sort(
      (a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0),
    );
    return {
      productIds: products.map((p) => p.id),
      products,
    };
  }

  async syncWishlist(userId: string, productIds: string[]) {
    const unique = [...new Set(productIds.filter(Boolean))];
    await this.prisma.$transaction(async (tx) => {
      await tx.wishlistItem.deleteMany({ where: { userId } });
      if (unique.length) {
        await tx.wishlistItem.createMany({
          data: unique.map((productId) => ({ userId, productId })),
          skipDuplicates: true,
        });
      }
    });
    return this.getWishlist(userId);
  }

  async getCart(userId: string) {
    const rows = await this.prisma.savedCartItem.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
    });
    if (!rows.length) {
      return { items: [] as Array<SavedCartLine & { product: unknown }> };
    }
    const productIds = [...new Set(rows.map((r) => r.productId))];
    const products = await this.catalog.findPublishedByIds(productIds);
    const byId = new Map(products.map((p) => [p.id, p]));
    const items = rows
      .filter((r) => byId.has(r.productId))
      .map((r) => ({
        productId: r.productId,
        size: r.size,
        quantity: r.quantity,
        product: byId.get(r.productId)!,
      }));
    return { items };
  }

  async syncCart(userId: string, lines: SavedCartLine[]) {
    const cleaned = lines
      .filter(
        (l) =>
          l.productId?.trim() &&
          l.size?.trim() &&
          Number.isFinite(l.quantity) &&
          l.quantity > 0,
      )
      .map((l) => ({
        productId: l.productId.trim(),
        size: l.size.trim(),
        quantity: Math.min(99, Math.max(1, Math.floor(l.quantity))),
      }));

    await this.prisma.$transaction(async (tx) => {
      await tx.savedCartItem.deleteMany({ where: { userId } });
      if (cleaned.length) {
        await tx.savedCartItem.createMany({
          data: cleaned.map((l) => ({
            userId,
            productId: l.productId,
            size: l.size,
            quantity: l.quantity,
          })),
          skipDuplicates: true,
        });
      }
    });
    return this.getCart(userId);
  }
}
