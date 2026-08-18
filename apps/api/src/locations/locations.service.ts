import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { HouseholdAccessService } from '../households/household-access.service';
import { mapItem } from '../items/item.mapper';
import type { CreateLocationDto, UpdateLocationDto } from './locations.dto';

export interface LocationNode {
  id: string;
  name: string;
  kind: string;
  icon: string | null;
  sortOrder: number;
  itemsCount: number;
  children: LocationNode[];
}

@Injectable()
export class LocationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: HouseholdAccessService,
  ) {}

  // ═══════════════════════════════════════════════════════════════════════════
  //  ДЕРЕВО МІСЦЬ
  //
  //  Тут свідоме архітектурне рішення: беремо ВСІ локації домівки одним
  //  запитом і складаємо дерево в памʼяті.
  //
  //  Чому не рекурсивний CTE: локацій у квартирі — десятки, максимум сотні.
  //  Один запит + O(n) складання в JS дешевше й простіше за рекурсію в БД.
  //  Правило: рекурсія в базі потрібна, коли дерево велике або коли треба
  //  фільтрувати/агрегувати всередині запиту (як у getPath нижче).
  //
  //  ⚠️ А ось цього робити НЕ МОЖНА (і це той самий N+1, тільки рекурсивний):
  //      async function loadChildren(id) {
  //        const children = await prisma.location.findMany({ where: { parentId: id } });
  //        for (const c of children) c.children = await loadChildren(c.id);  // ← запит на кожен вузол
  //      }
  //  На дереві з 60 вузлів це 60 запитів замість одного.
  // ═══════════════════════════════════════════════════════════════════════════
  async tree(userId: string, householdId: string): Promise<LocationNode[]> {
    await this.access.requireAccess(userId, householdId);

    const locations = await this.prisma.location.findMany({
      where: { householdId },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: {
        // _count замість окремого запиту на кожну локацію.
        // ⚠️ Це кількість речей БЕЗПОСЕРЕДНЬО в цьому вузлі, без нащадків.
        // Сумарну по піддереву рахує окремий метод — див. subtreeItemCount().
        _count: { select: { items: { where: { deletedAt: null } } } },
      },
    });

    // Складання дерева за один прохід. Спочатку кладемо всі вузли в Map,
    // потім кожен чіпляємо до батька. O(n), без вкладених циклів.
    const byId = new Map<string, LocationNode>();
    for (const location of locations) {
      byId.set(location.id, {
        id: location.id,
        name: location.name,
        kind: location.kind,
        icon: location.icon,
        sortOrder: location.sortOrder,
        itemsCount: location._count.items,
        children: [],
      });
    }

    const roots: LocationNode[] = [];
    for (const location of locations) {
      const node = byId.get(location.id)!;
      if (location.parentId) {
        // Батько може бути відсутній лише при пошкоджених даних —
        // FK у БД цього не допускає, але код не має падати навіть тоді.
        byId.get(location.parentId)?.children.push(node) ?? roots.push(node);
      } else {
        roots.push(node);
      }
    }

    return roots;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  ⭐ РЕКУРСИВНИЙ CTE — «де саме лежить скотч»
  //
  //  Повертає повний шлях від кореня: [Кухня, Тумбочка права нижня, Біла коробка]
  //  Саме це показується у відповіді пошуку — головний сценарій застосунку.
  //
  //  ЯК ЧИТАТИ WITH RECURSIVE (це простіше, ніж виглядає):
  //    1. якірна частина (до UNION ALL) виконується один раз — це стартовий рядок;
  //    2. рекурсивна частина (після UNION ALL) виконується знову й знову,
  //       щоразу приєднуючись до результату попереднього кроку;
  //    3. зупиняється, коли черговий крок не дав жодного рядка.
  //
  //  Тут ми йдемо ВГОРУ по дереву: від коробки до тумбочки, від тумбочки
  //  до кухні, поки parentId не стане NULL.
  //
  //  ⚠️ ЗАХИСТ ВІД ЗАЦИКЛЕННЯ: `WHERE depth < 20`. Якщо в даних раптом
  //  виникне цикл (A → B → A), запит крутитиметься вічно й покладе базу.
  //  У Postgres 14+ є CYCLE-клауза, але простий ліміт глибини надійніший
  //  і зрозуміліший. Правило: будь-яка рекурсія має мати запобіжник.
  //
  //  ⚠️ ЛАПКИ: колонки в Prisma camelCase, тому "parentId", а не parentId.
  //  Без лапок Postgres шукатиме колонку parentid і не знайде.
  // ═══════════════════════════════════════════════════════════════════════════
  async getPath(
    householdId: string,
    locationId: string,
  ): Promise<Array<{ id: string; name: string; kind: string; icon: string | null }>> {
    const rows = await this.prisma.$queryRaw<
      Array<{ id: string; name: string; kind: string; icon: string | null; depth: number }>
    >`
      WITH RECURSIVE ancestry AS (
        -- якірна частина: сама локація
        SELECT id, name, kind, icon, "parentId", 1 AS depth
          FROM locations
         WHERE id = ${locationId}::uuid
           AND "householdId" = ${householdId}::uuid

        UNION ALL

        -- рекурсивна частина: батько попереднього рядка
        SELECT l.id, l.name, l.kind, l.icon, l."parentId", a.depth + 1
          FROM locations l
          JOIN ancestry a ON l.id = a."parentId"
         WHERE a.depth < 20
      )
      SELECT id, name, kind, icon, depth
        FROM ancestry
       ORDER BY depth DESC   -- від кореня до листка: Кухня → Тумбочка → Коробка
    `;

    return rows.map(({ id, name, kind, icon }) => ({ id, name, kind, icon }));
  }

  /**
   * Усі id піддерева, включно з самою локацією.
   * Потрібно, щоб «зайти в Кухню» показувало і те, що лежить у тумбочках усередині.
   *
   * Тут рекурсія йде ВНИЗ — від батька до дітей. Дзеркально до getPath.
   */
  async subtreeIds(householdId: string, locationId: string): Promise<string[]> {
    const rows = await this.prisma.$queryRaw<Array<{ id: string }>>`
      WITH RECURSIVE subtree AS (
        SELECT id, 1 AS depth
          FROM locations
         WHERE id = ${locationId}::uuid
           AND "householdId" = ${householdId}::uuid

        UNION ALL

        SELECT l.id, s.depth + 1
          FROM locations l
          JOIN subtree s ON l."parentId" = s.id
         WHERE s.depth < 20
      )
      SELECT id FROM subtree
    `;

    return rows.map((row) => row.id);
  }

  /** Вміст локації: підлокації + речі (включно з тим, що лежить глибше). */
  async contents(userId: string, householdId: string, locationId: string) {
    await this.access.requireAccess(userId, householdId);

    const location = await this.prisma.location.findFirst({
      where: { id: locationId, householdId },
    });
    if (!location) {
      throw new NotFoundException({ error: 'NOT_FOUND', message: 'Місце не знайдено' });
    }

    const [path, ids, children] = await Promise.all([
      this.getPath(householdId, locationId),
      this.subtreeIds(householdId, locationId),
      this.prisma.location.findMany({
        where: { householdId, parentId: locationId },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        include: { _count: { select: { items: { where: { deletedAt: null } } } } },
      }),
    ]);

    const items = await this.prisma.item.findMany({
      where: { householdId, deletedAt: null, locationId: { in: ids } },
      orderBy: [{ name: 'asc' }],
      take: 200,
      include: { category: true, location: true },
    });

    return {
      location: { id: location.id, name: location.name, kind: location.kind, icon: location.icon },
      path,
      children: children.map((child) => ({
        id: child.id,
        name: child.name,
        kind: child.kind,
        icon: child.icon,
        itemsCount: child._count.items,
      })),
      items: items.map(mapItem),
    };
  }

  async create(userId: string, householdId: string, dto: CreateLocationDto) {
    await this.access.requireAccess(userId, householdId);

    if (dto.parentId) {
      const parent = await this.prisma.location.findFirst({
        where: { id: dto.parentId, householdId },
        select: { id: true },
      });
      if (!parent) {
        throw new NotFoundException({ error: 'NOT_FOUND', message: 'Батьківське місце не знайдено' });
      }
    }

    return this.prisma.location.create({
      data: {
        householdId,
        name: dto.name,
        kind: dto.kind,
        parentId: dto.parentId ?? null,
        icon: dto.icon ?? null,
        sortOrder: dto.sortOrder,
      },
    });
  }

  async update(userId: string, householdId: string, locationId: string, dto: UpdateLocationDto) {
    await this.access.requireAccess(userId, householdId);

    // ⚠️ ПЕРЕВІРКА ЦИКЛУ. Якщо дозволити перенести «Кухню» всередину
    // «Коробки», яка лежить у цій же кухні, вийде замкнене кільце.
    // Дані стануть некоректними, а рекурсивний CTE зациклиться
    // (і врятує тільки depth < 20).
    // Інваріант перевіряємо ДО запису, а не після.
    if (dto.parentId) {
      if (dto.parentId === locationId) {
        throw new BadRequestException({
          error: 'CYCLE',
          message: 'Місце не може лежати саме в собі',
        });
      }

      const descendants = await this.subtreeIds(householdId, locationId);
      if (descendants.includes(dto.parentId)) {
        throw new BadRequestException({
          error: 'CYCLE',
          message: 'Не можна перемістити місце всередину його ж вмісту',
        });
      }
    }

    const result = await this.prisma.location.updateMany({
      where: { id: locationId, householdId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.kind !== undefined ? { kind: dto.kind } : {}),
        ...(dto.icon !== undefined ? { icon: dto.icon } : {}),
        ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
        ...(dto.parentId !== undefined ? { parentId: dto.parentId } : {}),
      },
    });

    if (result.count === 0) {
      throw new NotFoundException({ error: 'NOT_FOUND', message: 'Місце не знайдено' });
    }

    return this.prisma.location.findFirstOrThrow({ where: { id: locationId, householdId } });
  }

  async remove(userId: string, householdId: string, locationId: string) {
    await this.access.requireAccess(userId, householdId);

    // Речі не видаляємо разом із місцем — у схемі стоїть onDelete: SetNull.
    // Втратити місце зберігання не страшно, втратити саму річ — страшно.
    // А от підлокації підуть каскадом (onDelete: Cascade на self-relation),
    // тому попереджаємо користувача на фронті.
    const result = await this.prisma.location.deleteMany({ where: { id: locationId, householdId } });

    if (result.count === 0) {
      throw new NotFoundException({ error: 'NOT_FOUND', message: 'Місце не знайдено' });
    }

    return { ok: true };
  }
}
