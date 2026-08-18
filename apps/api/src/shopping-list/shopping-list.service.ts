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

  /** Активний список домівки. Створюється автоматично, якщо його немає. */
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
      // Спочатку невиконані, потім за часом додавання.
      // Дрібниця, але саме такі дрібниці роблять список зручним у магазині.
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

  /**
   * ═══════════════════════════════════════════════════════════════════════════
   *  ДОДАВАННЯ В СПИСОК — ТУТ ДВА РІВНІ ЗАХИСТУ ВІД ДУБЛІВ ОДНОЧАСНО
   *
   *  1. Idempotency-Key (заголовок) — захищає від ПОВТОРУ ТОГО САМОГО ЗАПИТУ:
   *     подвійний клік, ретрай після таймауту, повтор із черги.
   *
   *  2. @@unique([listId, itemId]) у БД — захищає від ДУБЛЯ СУТНОСТІ:
   *     ту саму річ не можна додати в список двічі, навіть різними запитами
   *     з різних пристроїв в одну мілісекунду.
   *
   *  Це РІЗНІ гарантії, і вони не замінюють одна одну. Класична помилка —
   *  думати, що ідемпотентність робить унікальний індекс непотрібним.
   *  Ключ захищає від повтору запиту, індекс — від конфлікту стану.
   * ═══════════════════════════════════════════════════════════════════════════
   */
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

          // upsert замість «перевір і встав».
          // ⚠️ Тонкість: upsert у Prisma теж може впасти з 23505 під високою
          // конкурентністю, бо всередині це SELECT + INSERT/UPDATE.
          // Для домашнього застосунку це прийнятно; там, де це критично,
          // роблять INSERT ... ON CONFLICT DO UPDATE напряму.
          const entry = await this.prisma.shoppingListItem.upsert({
            where: { listId_itemId: { listId: list.id, itemId: dto.itemId } },
            create: {
              listId: list.id,
              itemId: dto.itemId,
              quantity: new Prisma.Decimal(dto.quantity),
              unit: dto.unit,
            },
            // Додали те, що вже є → не дублюємо рядок, а знімаємо позначку
            // «куплено». Це саме та поведінка, якої очікує людина.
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
      // Перевірка належності до домівки — через звʼязок list.householdId.
      // Prisma дозволяє фільтрувати по вкладених відношеннях, і це
      // перетворюється на JOIN. Без цієї умови будь-хто, знаючи id позиції,
      // редагував би чужий список.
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

  /**
   * ═══════════════════════════════════════════════════════════════════════════
   *  «КУПИЛА» — ТРАНЗАКЦІЯ З ТРЬОХ ДІЙ
   *
   *  1. позначити позицію виконаною;
   *  2. збільшити залишок речі вдома;
   *  3. записати покупку (магазин, ціна) в історію.
   *
   *  Усе або нічого. Інакше можна отримати «позначено куплено», але залишок
   *  не змінився — і людина знову піде купувати те, що вже стоїть у шафі.
   *
   *  ⚠️ ЗВЕРНИ УВАГУ на крок 2: усередині транзакції ми знову використовуємо
   *  АТОМАРНИЙ інкремент (`increment`), а не «прочитали → додали → записали».
   *  Транзакція не рятує від lost update на READ COMMITTED — про це
   *  великий коментар в items.service.ts → adjustQuantity().
   * ═══════════════════════════════════════════════════════════════════════════
   */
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
          // increment → SQL `SET quantity = quantity + $1`.
          // Рахує база, а не код. Ніякого вікна між читанням і записом.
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
