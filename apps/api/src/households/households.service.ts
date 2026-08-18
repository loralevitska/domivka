import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { HouseholdAccessService } from './household-access.service';
import { DEFAULT_CATEGORIES, DEFAULT_LOCATIONS } from './household.defaults';
import type { AddMemberDto, CreateHouseholdDto, UpdateHouseholdDto } from './households.dto';

@Injectable()
export class HouseholdsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: HouseholdAccessService,
  ) {}

  /**
   * Список домівок користувача з лічильниками.
   *
   * ⚠️ ТУТ ЛЕГКО ЗРОБИТИ N+1. Наївний варіант:
   *     for (const h of households) {
   *       h.itemsCount = await prisma.item.count({ where: { householdId: h.id } });
   *     }
   *   → 1 + N запитів.
   *
   * Правильно — `_count`: Prisma збирає це в один запит з підрахунком
   * на боці бази. Перевір: PRISMA_LOG_QUERIES=true і подивись, скільки
   * рядків зʼявиться в консолі.
   */
  async list(userId: string) {
    const memberships = await this.prisma.membership.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
      include: {
        household: {
          include: {
            _count: {
              select: {
                items: true,
                locations: true,
                members: true,
              },
            },
          },
        },
      },
    });

    return memberships.map((m) => ({
      id: m.household.id,
      name: m.household.name,
      role: m.role,
      createdAt: m.household.createdAt,
      counts: {
        items: m.household._count.items,
        locations: m.household._count.locations,
        members: m.household._count.members,
      },
    }));
  }

  /**
   * Створення домівки — ще одна транзакція «все або нічого».
   * Домівка без членства = домівка, до якої ніхто не має доступу,
   * тобто мертві дані назавжди.
   */
  async create(userId: string, dto: CreateHouseholdDto) {
    return this.prisma.$transaction(async (tx) => {
      const household = await tx.household.create({
        data: { name: dto.name, ownerId: userId },
      });

      await tx.membership.create({
        data: { userId, householdId: household.id, role: 'owner' },
      });

      await tx.shoppingList.create({
        data: { householdId: household.id, name: 'Список покупок' },
      });

      if (dto.withDefaults) {
        await tx.category.createMany({
          data: DEFAULT_CATEGORIES.map((c, i) => ({
            householdId: household.id,
            name: c.name,
            slug: c.slug,
            icon: c.icon,
            sortOrder: i,
          })),
        });

        await tx.location.createMany({
          data: DEFAULT_LOCATIONS.map((l, i) => ({
            householdId: household.id,
            name: l.name,
            kind: 'room',
            icon: l.icon,
            sortOrder: i,
          })),
        });
      }

      return household;
    });
  }

  async findOne(userId: string, householdId: string) {
    // Перший рядок кожного методу, який працює з чужими даними.
    // Не забути його неможливо: без нього нижче просто нічого не працює.
    const role = await this.access.requireAccess(userId, householdId);

    const household = await this.prisma.household.findUniqueOrThrow({
      where: { id: householdId },
      include: {
        members: {
          include: { user: { select: { id: true, name: true, email: true } } },
          orderBy: { createdAt: 'asc' },
        },
        _count: { select: { items: true, locations: true, categories: true } },
      },
    });

    return {
      id: household.id,
      name: household.name,
      role,
      members: household.members.map((m) => ({
        id: m.user.id,
        name: m.user.name,
        email: m.user.email,
        role: m.role,
      })),
      counts: household._count,
    };
  }

  async update(userId: string, householdId: string, dto: UpdateHouseholdDto) {
    await this.access.requireOwner(userId, householdId);
    return this.prisma.household.update({ where: { id: householdId }, data: dto });
  }

  async remove(userId: string, householdId: string) {
    await this.access.requireOwner(userId, householdId);

    // Каскадне видалення описане в schema.prisma (onDelete: Cascade).
    // Видалиться все: локації, категорії, речі, списки. Це небезпечна
    // операція, тому фронт питає підтвердження назвою домівки.
    //
    // У справжньому продукті тут було б мʼяке видалення + вікно на відкат,
    // бо «випадково видалив усе» — найдорожчий тип звернення в підтримку.
    await this.prisma.household.delete({ where: { id: householdId } });
    return { ok: true };
  }

  /**
   * Додати учасника (щоб хлопець чи тато бачили ту саму квартиру).
   *
   * Спрощення: додаємо одразу за email, без листа-запрошення.
   * У продукті так робити НЕ можна — це дозволяє додавати людину в чужу
   * домівку без її згоди. Правильно: створити запрошення з токеном,
   * надіслати лист, а членство створити після переходу за посиланням.
   */
  async addMember(userId: string, householdId: string, dto: AddMemberDto) {
    await this.access.requireOwner(userId, householdId);

    const invited = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (!invited) {
      throw new NotFoundException({
        error: 'USER_NOT_FOUND',
        message: 'Користувача з такою поштою не знайдено. Спершу хай зареєструється.',
      });
    }

    // Не перевіряємо «а чи вже є членство» окремим запитом — покладаємось на
    // унікальний індекс @@unique([userId, householdId]) і ловимо 409.
    // Той самий принцип, що й з email при реєстрації.
    await this.prisma.membership.create({
      data: { userId: invited.id, householdId, role: 'member' },
    });

    return { ok: true };
  }

  async removeMember(userId: string, householdId: string, memberUserId: string) {
    await this.access.requireOwner(userId, householdId);

    const household = await this.prisma.household.findUniqueOrThrow({
      where: { id: householdId },
      select: { ownerId: true },
    });

    // Інваріант: домівка не може лишитись без власника.
    // Такі перевірки — це бізнес-правило (422), а не помилка формату (400).
    if (household.ownerId === memberUserId) {
      throw new BadRequestException({
        error: 'CANNOT_REMOVE_OWNER',
        message: 'Не можна видалити власника домівки',
      });
    }

    await this.prisma.membership.delete({
      where: { userId_householdId: { userId: memberUserId, householdId } },
    });

    return { ok: true };
  }
}
