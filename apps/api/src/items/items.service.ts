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

  // ═══════════════════════════════════════════════════════════════════════════
  //  СТВОРЕННЯ: ТРАНЗАКЦІЯ ТА ЇЇ МЕЖІ
  //
  //  Це буквально питання №2 з твого HR-раунду, тільки замість
  //  «замовлення + позиції» тут «річ + покупки».
  // ═══════════════════════════════════════════════════════════════════════════
  async create(userId: string, householdId: string, dto: CreateItemDto) {
    await this.access.requireAccess(userId, householdId);

    // Перевірка, що категорія й локація належать ЦІЙ домівці.
    // Без неї можна створити річ у своїй домівці, але прив'язати її до чужої
    // локації — і в чужому інтерфейсі зʼявиться твоя річ. Класична дірка:
    // власника перевірили для головного обʼєкта і забули для вкладених id.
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

    /*
     * ── ЩО НАВМИСНО ЛИШИЛОСЬ ЗА МЕЖАМИ ТРАНЗАКЦІЇ ──────────────────────────
     *
     * Усередину транзакції НЕ можна класти:
     *   • HTTP-виклики (списання в Stripe, надсилання листа, виклик LLM);
     *   • завантаження/стискання фото;
     *   • відправку аналітики.
     *
     * Дві причини, обидві варто вміти назвати:
     *
     *  1. ВОНИ НЕ ВІДКОЧУЮТЬСЯ. Якщо після зовнішнього виклику транзакція
     *     впаде, БД відкотиться, а лист уже полетів і гроші вже списані.
     *
     *  2. ВОНИ ТРИМАЮТЬ КОНЕКШН І ЛОКИ. Зовнішній виклик на 3 секунди — це
     *     3 секунди зайнятого зʼєднання з пулу. Під навантаженням пул
     *     вигорає, і лягає ВЕСЬ застосунок, а не тільки ця ручка.
     *
     * Як правильно робити зовнішні ефекти атомарно з даними:
     *   TRANSACTIONAL OUTBOX — у тій самій транзакції пишемо рядок у таблицю
     *   `outbox`, а окремий воркер його читає й виконує з ретраями.
     *   Подія не загубиться, якщо БД закомітилась, і не відправиться,
     *   якщо ні. Для розподілених процесів — сага з компенсаціями.
     *   (Роадмапа: docs/ROADMAP.md, розділ «Черги та outbox».)
     */

    return this.findOne(userId, householdId, item.id);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  СПИСОК: KEYSET-ПАГІНАЦІЯ І ВІДСУТНІСТЬ N+1
  // ═══════════════════════════════════════════════════════════════════════════
  async list(userId: string, householdId: string, query: ListItemsQuery) {
    await this.access.requireAccess(userId, householdId);

    const cursor = query.cursor ? decodeCursor(query.cursor) : null;

    const where: Prisma.ItemWhereInput = {
      // householdId у КОЖНОМУ запиті. Це не дублювання — це і є авторизація
      // на рівні рядків. Немає жодного шляху дістати чужу річ, бо немає
      // жодного запиту без цього фільтра.
      householdId,
      deletedAt: null,
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.locationId ? { locationId: query.locationId } : {}),
      ...(cursor
        ? {
            // Кортежне порівняння (createdAt, id) < (cursor.createdAt, cursor.id).
            // Prisma не вміє кортежі напряму, тому розписуємо руками через OR:
            //   createdAt < X  АБО  (createdAt = X І id < Y)
            // Це рівно те саме, що WHERE (a, b) < (x, y) у сирому SQL.
            OR: [
              { createdAt: { lt: new Date(cursor.createdAt) } },
              { createdAt: new Date(cursor.createdAt), id: { lt: cursor.id } },
            ],
          }
        : {}),
    };

    const items = await this.prisma.item.findMany({
      where,
      // ⚠️ ПОРЯДОК СОРТУВАННЯ МАЄ ТОЧНО ЗБІГАТИСЬ З ІНДЕКСОМ
      // @@index([householdId, createdAt(Desc), id(Desc)]) зі schema.prisma.
      // Не збігся — планувальник додасть окремий Sort, і вся економія зникне.
      // Перевіряється через EXPLAIN (див. prisma/sql/explain-playground.sql).
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],

      // Беремо на 1 більше, ніж просили. Якщо прийшов зайвий рядок — значить,
      // наступна сторінка існує. Це дешевше, ніж окремий COUNT(*),
      // який на великій таблиці коштує повного сканування.
      take: query.limit + 1,

      // ── ТУТ ЖИВЕ ЗАХИСТ ВІД N+1 ─────────────────────────────────────────
      // include змушує Prisma дістати категорії й локації пакетно
      // (кілька запитів з IN (...)), а не по одному на кожен рядок.
      //
      // Наївний варіант, який породжує N+1:
      //   for (const item of items) {
      //     item.category = await prisma.category.findUnique(...)  // ← N запитів
      //   }
      //
      // ⚠️ N+1 не видно в EXPLAIN і не видно в метриці «повільний запит»:
      // кожен окремий запит швидкий, їх просто сто. Ловиться логом кількості
      // запитів на ендпойнт → PRISMA_LOG_QUERIES=true в .env.
      include: { category: true, location: true },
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
      // findFirst із householdId, а НЕ findUnique({ where: { id } }).
      // findUnique знайшов би річ у будь-якій домівці — і ми б віддали чуже.
      where: { id: itemId, householdId, deletedAt: null },
      include: {
        category: true,
        location: true,
        purchases: { orderBy: { purchasedAt: 'desc' }, take: 20 },
      },
    });

    if (!item) {
      throw new NotFoundException({ error: 'NOT_FOUND', message: 'Річ не знайдено' });
    }

    // Повний шлях «Кухня / Тумбочка права нижня / Біла коробка» —
    // рекурсивний CTE, див. locations.service.ts.
    const path = item.locationId ? await this.locations.getPath(householdId, item.locationId) : [];

    return { ...mapItem(item), locationPath: path };
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  ОНОВЛЕННЯ КАРТКИ: ОПТИМІСТИЧНИЙ ЛОК
  //
  //  Сценарій: ти редагуєш картку «Скотч» на ноуті, хлопець у цей самий час —
  //  на телефоні. Хто збереже другим, той затре чужі зміни й навіть не дізнається.
  //  Це теж lost update, просто на рівні всієї форми, а не одного лічильника.
  // ═══════════════════════════════════════════════════════════════════════════
  async update(userId: string, householdId: string, itemId: string, dto: UpdateItemDto) {
    await this.access.requireAccess(userId, householdId);
    await this.assertRefsBelongToHousehold(householdId, dto.categoryId, dto.locationId);

    const { version, ...fields } = dto;

    // updateMany, а не update — навмисно.
    // update кидає помилку, якщо рядок не знайдено, і не дає вказати додаткові
    // умови у where. А нам треба саме УМОВНЕ оновлення:
    //     WHERE id = ? AND householdId = ? AND version = ?
    // і отримати кількість оновлених рядків.
    const result = await this.prisma.item.updateMany({
      where: { id: itemId, householdId, deletedAt: null, version },
      data: {
        ...this.toUpdateData(fields),
        // Кожне збереження піднімає версію на 1.
        version: { increment: 1 },
      },
    });

    if (result.count === 0) {
      // Нуль оновлених рядків означає одне з двох. Розрізняємо додатковим
      // запитом, бо коди відповіді мають бути різні: 404 «немає такого»
      // і 409 «є, але хтось випередив».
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

  // ═══════════════════════════════════════════════════════════════════════════
  //  ⭐ ГОЛОВНИЙ НАВЧАЛЬНИЙ МЕТОД ЦЬОГО ПРОЄКТУ ⭐
  //
  //  ЗМІНА КІЛЬКОСТІ — АТОМАРНИЙ УМОВНИЙ UPDATE ПРОТИ LOST UPDATE
  //
  //  ── ЯК ЦЕ ЛАМАЄТЬСЯ (НЕ РОБИ ТАК) ────────────────────────────────────────
  //
  //    const item = await prisma.item.findUnique({ where: { id } });   // читаємо
  //    if (item.quantity + delta < 0) throw new ConflictException();   // перевіряємо в КОДІ
  //    await prisma.item.update({                                      // пишемо
  //      where: { id },
  //      data: { quantity: item.quantity + delta },                    // ← значення порахував КОД
  //    });
  //
  //  Два паралельні запити (ти на ноуті, хлопець на телефоні — обидва взяли
  //  по рулону скотча):
  //
  //     запит A: SELECT → бачить 10
  //     запит B: SELECT → бачить 10        ← те саме значення!
  //     запит A: UPDATE quantity = 9
  //     запит B: UPDATE quantity = 9       ← затер оновлення A
  //
  //  Результат 9 замість 8. Помилок немає, логи чисті, дані неправильні.
  //  НАЗВА: race condition, різновид — LOST UPDATE.
  //
  //  ── ЧОМУ «ОБЕРНУТИ В ТРАНЗАКЦІЮ» НЕ ДОПОМАГАЄ ────────────────────────────
  //
  //  Дефолтний рівень ізоляції в Postgres — READ COMMITTED. На ньому кожна
  //  команда бачить свіжий закомічений знімок, але між твоїм SELECT і твоїм
  //  UPDATE база НІЧОГО не тримає. Обидві транзакції прочитають 10 і обидві
  //  успішно закоміняться. Транзакція дає атомарність, а тут потрібна
  //  ІЗОЛЯЦІЯ або ЛОК — це різні гарантії.
  //
  //  💡 Саме цієї фрази забракло у відповіді про промокод.
  //
  //  ── ЯК ЦЕ ПРАЦЮЄ ПРАВИЛЬНО (код нижче) ───────────────────────────────────
  //
  //    UPDATE items
  //       SET quantity = quantity + $delta      ← рахує БАЗА, не код
  //     WHERE id = $id
  //       AND quantity + $delta >= 0            ← і сама перевіряє умову
  //    RETURNING quantity;
  //
  //  Це ОДНА операція: читання й запис відбуваються всередині неї, вікна
  //  між ними не існує. Postgres сам бере рядковий лок на час UPDATE
  //  і серіалізує конкурентів. Ми не написали жодного слова про локи.
  //
  //  Оновилось 0 рядків → умова не виконалась → 409. Не виняткова ситуація,
  //  а штатний шлях виконання.
  //
  //  ── ЦЕ Ж САМЕ РІШЕННЯ ДЛЯ ПРОМОКОДУ ──────────────────────────────────────
  //    UPDATE promo_codes SET used_count = used_count + 1
  //     WHERE id = $1 AND used_count < max_uses RETURNING *;
  //
  //  ── ПЕРЕВІР САМА, ЦЕ 30 СЕКУНД ───────────────────────────────────────────
  //    npm run race-test        ← 50 паралельних запитів, має лишитись рівно 0
  //    prisma/sql/isolation-playground.sql, дослід 2 ← та сама гонка руками
  //
  //  ── АЛЬТЕРНАТИВИ І КОЛИ ВОНИ ПОТРІБНІ ────────────────────────────────────
  //   • SELECT ... FOR UPDATE (песимістичний лок) — коли між читанням і
  //     записом потрібна складна логіка, яку не запхнеш в один UPDATE.
  //     Ціна: усі конкуренти стоять у черзі.
  //   • колонка version (оптимістичний лок) — коли конфлікти рідкісні
  //     і хочеться показати користувачу «дані змінились» (див. update() вище).
  //   • SERIALIZABLE + ретрай на 40001 — найчистіше семантично, найдорожче.
  //   • унікальний констрейнт — коли треба гарантувати «один раз на юзера»
  //     (див. shopping-list: @@unique([listId, itemId])).
  //   • розподілений лок у Redis — тільки якщо стан НЕ в одній БД. Менш
  //     надійний і додає компонент, який теж може впасти.
  // ═══════════════════════════════════════════════════════════════════════════
  async adjustQuantity(userId: string, householdId: string, itemId: string, dto: AdjustQuantityDto) {
    await this.access.requireAccess(userId, householdId);

    // $queryRaw з тегованим шаблоном — це ПАРАМЕТРИЗОВАНИЙ запит.
    // Значення їдуть окремо від тексту запиту, тому SQL-ін'єкція неможлива
    // за побудовою. ⚠️ А ось $queryRawUnsafe зі склеюванням рядків
    // (`... WHERE name = '${input}'`) — це і є та сама вразливість.
    // Захист від ін'єкції — це параметризація, а не «санітизація рядка».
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
      // Знову розрізняємо два різні «нуль рядків»:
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

  // ═══════════════════════════════════════════════════════════════════════════
  //  МʼЯКЕ ВИДАЛЕННЯ
  // ═══════════════════════════════════════════════════════════════════════════
  async remove(userId: string, householdId: string, itemId: string) {
    await this.access.requireAccess(userId, householdId);

    const result = await this.prisma.item.updateMany({
      where: { id: itemId, householdId, deletedAt: null },
      data: { deletedAt: new Date() },
    });

    if (result.count === 0) {
      throw new NotFoundException({ error: 'NOT_FOUND', message: 'Річ не знайдено' });
    }

    /*
     * ⚠️ ПАСТКА SOFT DELETE, ЯКУ ТРЕБА ЗНАТИ:
     * у schema.prisma стоїть @@unique([householdId, name]). Він НЕ знає про
     * deletedAt. Тому після «видалення» скотча створити скотч знову не вийде —
     * прилетить 409.
     *
     * Правильний фікс — частковий унікальний індекс:
     *   CREATE UNIQUE INDEX ... ON items (household_id, lower(name))
     *   WHERE deleted_at IS NULL;
     * Він лежить у prisma/sql/extras.sql, розділ 6 — розкоментуй і застосуй,
     * щоб побачити різницю на власні очі.
     *
     * Друга частина проблеми: КОЖЕН запит тепер зобовʼязаний писати
     * `deletedAt: null`. Забула в одному місці — користувач бачить видалене.
     * У великих проєктах це виносять у Prisma middleware або в окремий
     * репозиторій, щоб фільтр не можна було забути.
     */

    return { ok: true };
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  ПОКУПКИ
  // ═══════════════════════════════════════════════════════════════════════════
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

    // Видаляємо через deleteMany з перевіркою належності до домівки —
    // інакше можна було б видалити чужу покупку, знаючи її id.
    const result = await this.prisma.purchase.deleteMany({
      where: { id: purchaseId, itemId, item: { householdId } },
    });

    if (result.count === 0) {
      throw new NotFoundException({ error: 'NOT_FOUND', message: 'Покупку не знайдено' });
    }

    return { ok: true };
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  ДАШБОРД
  // ═══════════════════════════════════════════════════════════════════════════
  async stats(userId: string, householdId: string) {
    await this.access.requireAccess(userId, householdId);

    // Три незалежні запити → Promise.all, а не три await підряд.
    // Три послідовні await по 20 мс = 60 мс. Паралельно = 20 мс.
    // ⚠️ Promise.all падає весь на першій помилці. Якщо потрібні всі
    // результати незалежно від збоїв — Promise.allSettled.
    // І ще: Promise.all на 1000 запитів покладе і твій пул, і downstream —
    // тоді потрібне обмеження конкурентності (p-limit, батчі).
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
        include: { category: true, location: true },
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

  // ── приватні хелпери ──────────────────────────────────────────────────────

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

  /**
   * Перетворює DTO на дані для Prisma, розрізняючи «поля немає» і «поле = null».
   *
   * undefined → ключ узагалі не потрапляє в data → Prisma не чіпає колонку.
   * null      → колонка очищається.
   * Саме так PATCH відрізняється від PUT.
   */
  private toUpdateData(fields: Omit<UpdateItemDto, 'version'>): Prisma.ItemUpdateInput {
    const data: Prisma.ItemUpdateInput = {};

    if (fields.name !== undefined) data.name = fields.name;
    if (fields.description !== undefined) data.description = fields.description;
    if (fields.unit !== undefined) data.unit = fields.unit;
    if (fields.notes !== undefined) data.notes = fields.notes;
    if (fields.photoPath !== undefined) data.photoPath = fields.photoPath;

    if (fields.minQuantity !== undefined) {
      data.minQuantity = fields.minQuantity === null ? null : new Prisma.Decimal(fields.minQuantity);
    }

    if (fields.categoryId !== undefined) {
      data.category = fields.categoryId ? { connect: { id: fields.categoryId } } : { disconnect: true };
    }

    if (fields.locationId !== undefined) {
      data.location = fields.locationId ? { connect: { id: fields.locationId } } : { disconnect: true };
    }

    return data;
  }
}
