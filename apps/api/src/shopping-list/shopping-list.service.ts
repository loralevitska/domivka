import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { HouseholdAccessService } from '../households/household-access.service';
import { IdempotencyService } from '../common/idempotency/idempotency.service';
import type {
  AddShoppingItemDto,
  PurchaseShoppingItemDto,
  UpdateShoppingItemDto,
} from './shopping-list.dto';

@Injectable()
export class ShoppingListService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: HouseholdAccessService,
    private readonly idempotency: IdempotencyService,
  ) {}

  async active(userId: string, householdId: string) {
    await this.access.requireAccess(userId, householdId);

    const list =
      (await this.prisma.shoppingList.findFirst({
        where: { householdId, isArchived: false },
        orderBy: { createdAt: 'asc' },
      })) ??
      (await this.prisma.shoppingList.create({
        data: { householdId, name: 'Список покупок' },
      }));

    const items = await this.prisma.shoppingListItem.findMany({
      where: { listId: list.id },
      orderBy: [{ isDone: 'asc' }, { createdAt: 'asc' }],
      include: {
        item: {
          include: { location: true, category: true },
        },
      },
    });

    return {
      id: list.id,
      name: list.name,
      items: items.map((entry) => ({
        id: entry.id,
        itemId: entry.itemId,
        name: entry.item?.name ?? entry.customName ?? '',
        quantity: Number(entry.quantity),
        unit: entry.unit,
        isDone: entry.isDone,
        location: entry.item?.location
          ? { id: entry.item.location.id, name: entry.item.location.name }
          : null,
        category: entry.item?.category
          ? { name: entry.item.category.name, icon: entry.item.category.icon }
          : null,
      })),
    };
  }

  async addItem(
    userId: string,
    householdId: string,
    dto: AddShoppingItemDto,
    idempotencyKey?: string,
  ) {
    await this.access.requireAccess(userId, householdId);

    return this.idempotency.run({
      userId,
      key: idempotencyKey,
      endpoint: `POST /households/${householdId}/shopping-list/items`,
      payload: dto,
      handler: async () => {
        const list = await this.requireActiveList(householdId);

        if (dto.itemId) {
          const item = await this.prisma.item.findFirst({
            where: { id: dto.itemId, householdId, deletedAt: null },
            select: { id: true, name: true, unit: true },
          });
          if (!item) {
            throw new NotFoundException({ error: 'NOT_FOUND', message: 'Річ не знайдено' });
          }

          const entry = await this.prisma.shoppingListItem.upsert({
            where: { listId_itemId: { listId: list.id, itemId: dto.itemId } },
            create: {
              listId: list.id,
              itemId: dto.itemId,
              quantity: new Prisma.Decimal(dto.quantity),
              unit: dto.unit,
            },
            update: { isDone: false, doneAt: null },
          });

          return { id: entry.id, name: item.name };
        }

        const entry = await this.prisma.shoppingListItem.create({
          data: {
            listId: list.id,
            customName: dto.customName!,
            quantity: new Prisma.Decimal(dto.quantity),
            unit: dto.unit,
          },
        });

        return { id: entry.id, name: dto.customName! };
      },
    });
  }

  async updateItem(
    userId: string,
    householdId: string,
    entryId: string,
    dto: UpdateShoppingItemDto,
  ) {
    await this.access.requireAccess(userId, householdId);

    const result = await this.prisma.shoppingListItem.updateMany({
      where: { id: entryId, list: { householdId } },
      data: {
        ...(dto.quantity !== undefined ? { quantity: new Prisma.Decimal(dto.quantity) } : {}),
        ...(dto.unit !== undefined ? { unit: dto.unit } : {}),
        ...(dto.isDone !== undefined ? { isDone: dto.isDone, doneAt: dto.isDone ? new Date() : null } : {}),
      },
    });

    if (result.count === 0) {
      throw new NotFoundException({ error: 'NOT_FOUND', message: 'Позицію не знайдено' });
    }

    return { ok: true };
  }

  async markPurchased(
    userId: string,
    householdId: string,
    entryId: string,
    dto: PurchaseShoppingItemDto,
  ) {
    await this.access.requireAccess(userId, householdId);

    const entry = await this.prisma.shoppingListItem.findFirst({
      where: { id: entryId, list: { householdId } },
      include: { item: true },
    });

    if (!entry) {
      throw new NotFoundException({ error: 'NOT_FOUND', message: 'Позицію не знайдено' });
    }

    const boughtQuantity = dto.quantity ?? Number(entry.quantity);

    await this.prisma.$transaction(async (tx) => {
      await tx.shoppingListItem.update({
        where: { id: entryId },
        data: { isDone: true, doneAt: new Date() },
      });

      if (entry.itemId) {
        await tx.item.update({
          where: { id: entry.itemId },
          data: { quantity: { increment: new Prisma.Decimal(boughtQuantity) } },
        });

        if (dto.price !== undefined || dto.shopName || dto.url) {
          await tx.purchase.create({
            data: {
              itemId: entry.itemId,
              shopName: dto.shopName ?? null,
              url: dto.url ?? null,
              price: dto.price === undefined ? null : new Prisma.Decimal(dto.price),
              currency: dto.currency,
              amount: new Prisma.Decimal(boughtQuantity),
              unit: entry.unit,
              purchasedAt: new Date(),
            },
          });
        }
      }
    });

    return { ok: true };
  }

  async removeItem(userId: string, householdId: string, entryId: string) {
    await this.access.requireAccess(userId, householdId);

    const result = await this.prisma.shoppingListItem.deleteMany({
      where: { id: entryId, list: { householdId } },
    });

    if (result.count === 0) {
      throw new NotFoundException({ error: 'NOT_FOUND', message: 'Позицію не знайдено' });
    }

    return { ok: true };
  }

  async clearDone(userId: string, householdId: string) {
    await this.access.requireAccess(userId, householdId);

    const list = await this.requireActiveList(householdId);
    const result = await this.prisma.shoppingListItem.deleteMany({
      where: { listId: list.id, isDone: true },
    });

    return { removed: result.count };
  }

  private async requireActiveList(householdId: string) {
    return (
      (await this.prisma.shoppingList.findFirst({
        where: { householdId, isArchived: false },
        orderBy: { createdAt: 'asc' },
      })) ??
      (await this.prisma.shoppingList.create({ data: { householdId, name: 'Список покупок' } }))
    );
  }
}
