import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { HouseholdAccessService } from '../households/household-access.service';
import { LocationsService } from '../locations/locations.service';
import { decodeCursor, encodeCursor } from '../common/pagination';
import { mapItem, mapPurchase } from './item.mapper';
import type {
  AdjustQuantityDto,
  CreateItemDto,
  ListItemsQuery,
  PurchaseInput,
  UpdateItemDto,
} from './items.dto';

@Injectable()
export class ItemsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: HouseholdAccessService,
    private readonly locations: LocationsService,
  ) {}

  async create(userId: string, householdId: string, dto: CreateItemDto) {
    await this.access.requireAccess(userId, householdId);

    await this.assertRefsBelongToHousehold(householdId, dto.categoryId, dto.locationId);

    const item = await this.prisma.$transaction(async (tx) => {
      const created = await tx.item.create({
        data: {
          householdId,
          name: dto.name,
          description: dto.description ?? null,
          categoryId: dto.categoryId ?? null,
          locationId: dto.locationId ?? null,
          quantity: new Prisma.Decimal(dto.quantity),
          unit: dto.unit,
          minQuantity: dto.minQuantity === undefined ? null : new Prisma.Decimal(dto.minQuantity),
          notes: dto.notes ?? null,
          photoPath: dto.photoPath ?? null,
        },
      });

      if (dto.purchases.length > 0) {
        await tx.purchase.createMany({
          data: dto.purchases.map((purchase) => this.toPurchaseData(created.id, purchase)),
        });
      }

      return created;
    });

    return this.findOne(userId, householdId, item.id);
  }

  async list(userId: string, householdId: string, query: ListItemsQuery) {
    await this.access.requireAccess(userId, householdId);

    const cursor = query.cursor ? decodeCursor(query.cursor) : null;

    const where: Prisma.ItemWhereInput = {
      householdId,
      deletedAt: null,
      ...(query.categoryId
        ? { category: { OR: [{ id: query.categoryId }, { parentId: query.categoryId }] } }
        : {}),
      ...(query.locationId ? { locationId: query.locationId } : {}),
      ...(cursor
        ? {
            // Keyset: (createdAt, id) < (cursor.createdAt, cursor.id)
            OR: [
              { createdAt: { lt: new Date(cursor.createdAt) } },
              { createdAt: new Date(cursor.createdAt), id: { lt: cursor.id } },
            ],
          }
        : {}),
    };

    const items = await this.prisma.item.findMany({
      where,
      // Must match the (householdId, createdAt DESC, id DESC) index.
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      // One extra row tells whether a next page exists.
      take: query.limit + 1,
      include: { category: { include: { parent: true } }, location: true },
    });

    const hasMore = items.length > query.limit;
    const page = hasMore ? items.slice(0, query.limit) : items;
    const last = page[page.length - 1];

    const mapped = page.map(mapItem);
    const filtered = query.lowOnly ? mapped.filter((item) => item.isLow) : mapped;

    return {
      items: filtered,
      nextCursor:
        hasMore && last ? encodeCursor({ createdAt: last.createdAt.toISOString(), id: last.id }) : null,
    };
  }

  async findOne(userId: string, householdId: string, itemId: string) {
    await this.access.requireAccess(userId, householdId);

    const item = await this.prisma.item.findFirst({
      where: { id: itemId, householdId, deletedAt: null },
      include: {
        category: { include: { parent: true } },
        location: true,
        purchases: { orderBy: { purchasedAt: 'desc' }, take: 20 },
      },
    });

    if (!item) {
      throw new NotFoundException({ error: 'NOT_FOUND', message: 'Річ не знайдено' });
    }

    const path = item.locationId ? await this.locations.getPath(householdId, item.locationId) : [];

    return { ...mapItem(item), locationPath: path };
  }

  async update(userId: string, householdId: string, itemId: string, dto: UpdateItemDto) {
    await this.access.requireAccess(userId, householdId);
    await this.assertRefsBelongToHousehold(householdId, dto.categoryId, dto.locationId);

    const { version, ...fields } = dto;

    const result = await this.prisma.item.updateMany({
      where: { id: itemId, householdId, deletedAt: null, version },
      data: {
        ...this.toUpdateData(fields),
        version: { increment: 1 },
      },
    });

    if (result.count === 0) {
      const exists = await this.prisma.item.findFirst({
        where: { id: itemId, householdId, deletedAt: null },
        select: { version: true },
      });

      if (!exists) {
        throw new NotFoundException({ error: 'NOT_FOUND', message: 'Річ не знайдено' });
      }

      throw new ConflictException({
        error: 'VERSION_CONFLICT',
        message: 'Хтось уже змінив цю річ. Оновіть сторінку й повторіть.',
        currentVersion: exists.version,
      });
    }

    return this.findOne(userId, householdId, itemId);
  }

  async adjustQuantity(userId: string, householdId: string, itemId: string, dto: AdjustQuantityDto) {
    await this.access.requireAccess(userId, householdId);

    // A single atomic UPDATE avoids lost updates under concurrent adjustments.
    const rows = await this.prisma.$queryRaw<Array<{ quantity: Prisma.Decimal }>>`
      UPDATE items
         SET quantity    = quantity + ${dto.delta}::numeric,
             "updatedAt" = now()
       WHERE id            = ${itemId}::uuid
         AND "householdId" = ${householdId}::uuid
         AND "deletedAt"   IS NULL
         AND quantity + ${dto.delta}::numeric >= 0
      RETURNING quantity
    `;

    if (rows.length === 0) {
      const item = await this.prisma.item.findFirst({
        where: { id: itemId, householdId, deletedAt: null },
        select: { quantity: true },
      });

      if (!item) {
        throw new NotFoundException({ error: 'NOT_FOUND', message: 'Річ не знайдено' });
      }

      throw new ConflictException({
        error: 'NOT_ENOUGH',
        message: 'Стільки немає — залишок не може стати відʼємним',
        currentQuantity: Number(item.quantity),
      });
    }

    return { id: itemId, quantity: Number(rows[0]!.quantity) };
  }

  async remove(userId: string, householdId: string, itemId: string) {
    await this.access.requireAccess(userId, householdId);

    const result = await this.prisma.item.updateMany({
      where: { id: itemId, householdId, deletedAt: null },
      data: { deletedAt: new Date() },
    });

    if (result.count === 0) {
      throw new NotFoundException({ error: 'NOT_FOUND', message: 'Річ не знайдено' });
    }

    return { ok: true };
  }

  async addPurchase(userId: string, householdId: string, itemId: string, dto: PurchaseInput) {
    await this.access.requireAccess(userId, householdId);

    const item = await this.prisma.item.findFirst({
      where: { id: itemId, householdId, deletedAt: null },
      select: { id: true },
    });
    if (!item) {
      throw new NotFoundException({ error: 'NOT_FOUND', message: 'Річ не знайдено' });
    }

    const purchase = await this.prisma.purchase.create({
      data: this.toPurchaseData(itemId, dto),
    });

    return mapPurchase(purchase);
  }

  async removePurchase(userId: string, householdId: string, itemId: string, purchaseId: string) {
    await this.access.requireAccess(userId, householdId);

    const result = await this.prisma.purchase.deleteMany({
      where: { id: purchaseId, itemId, item: { householdId } },
    });

    if (result.count === 0) {
      throw new NotFoundException({ error: 'NOT_FOUND', message: 'Покупку не знайдено' });
    }

    return { ok: true };
  }

  async stats(userId: string, householdId: string) {
    await this.access.requireAccess(userId, householdId);

    const [itemsCount, locationsCount, lowStock, recent] = await Promise.all([
      this.prisma.item.count({ where: { householdId, deletedAt: null } }),
      this.prisma.location.count({ where: { householdId } }),
      this.prisma.$queryRaw<Array<{ id: string; name: string; quantity: Prisma.Decimal; unit: string }>>`
        SELECT id, name, quantity, unit
          FROM items
         WHERE "householdId" = ${householdId}::uuid
           AND "deletedAt" IS NULL
           AND "minQuantity" IS NOT NULL
           AND quantity <= "minQuantity"
         ORDER BY name
         LIMIT 20
      `,
      this.prisma.item.findMany({
        where: { householdId, deletedAt: null },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 6,
        include: { category: { include: { parent: true } }, location: true },
      }),
    ]);

    return {
      itemsCount,
      locationsCount,
      lowStock: lowStock.map((row) => ({
        id: row.id,
        name: row.name,
        quantity: Number(row.quantity),
        unit: row.unit,
      })),
      recent: recent.map(mapItem),
    };
  }

  private async assertRefsBelongToHousehold(
    householdId: string,
    categoryId?: string | null,
    locationId?: string | null,
  ): Promise<void> {
    if (categoryId) {
      const category = await this.prisma.category.findFirst({
        where: { id: categoryId, householdId },
        select: { id: true },
      });
      if (!category) {
        throw new NotFoundException({ error: 'NOT_FOUND', message: 'Категорію не знайдено' });
      }
    }

    if (locationId) {
      const location = await this.prisma.location.findFirst({
        where: { id: locationId, householdId },
        select: { id: true },
      });
      if (!location) {
        throw new NotFoundException({ error: 'NOT_FOUND', message: 'Місце не знайдено' });
      }
    }
  }

  private toPurchaseData(itemId: string, purchase: PurchaseInput): Prisma.PurchaseCreateManyInput {
    return {
      itemId,
      shopName: purchase.shopName ?? null,
      url: purchase.url ?? null,
      price: purchase.price === undefined ? null : new Prisma.Decimal(purchase.price),
      currency: purchase.currency,
      amount: purchase.amount === undefined ? null : new Prisma.Decimal(purchase.amount),
      unit: purchase.unit ?? null,
      purchasedAt: purchase.purchasedAt ?? new Date(),
      note: purchase.note ?? null,
    };
  }

  private toUpdateData(fields: Omit<UpdateItemDto, 'version'>): Prisma.ItemUncheckedUpdateManyInput {
    const data: Prisma.ItemUncheckedUpdateManyInput = {};

    if (fields.name !== undefined) data.name = fields.name;
    if (fields.description !== undefined) data.description = fields.description;
    if (fields.unit !== undefined) data.unit = fields.unit;
    if (fields.notes !== undefined) data.notes = fields.notes;
    if (fields.photoPath !== undefined) data.photoPath = fields.photoPath;

    if (fields.minQuantity !== undefined) {
      data.minQuantity = fields.minQuantity === null ? null : new Prisma.Decimal(fields.minQuantity);
    }

    if (fields.categoryId !== undefined) data.categoryId = fields.categoryId;
    if (fields.locationId !== undefined) data.locationId = fields.locationId;

    return data;
  }
}
