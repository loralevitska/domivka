import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { HouseholdAccessService } from '../households/household-access.service';
import { publicUrl } from '../storage/storage.service';

interface SearchRow {
  id: string;
  name: string;
  description: string | null;
  quantity: Prisma.Decimal;
  unit: string;
  photoPath: string | null;
  locationId: string | null;
  locationName: string | null;
  categoryName: string | null;
  categoryIcon: string | null;
  rank: number;
}

@Injectable()
export class SearchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: HouseholdAccessService,
  ) {}

  /**
   * ═══════════════════════════════════════════════════════════════════════════
   *  ГОЛОВНИЙ СЦЕНАРІЙ ЗАСТОСУНКУ
   *
   *  «Ввожу "скотч" → бачу: Кухня / Тумбочка права нижня / Біла коробка»
   *
   *  Тут три навчальні теми одразу:
   *   1. пошук по підрядку й чому звичайний індекс не працює;
   *   2. ранжування результатів (точний збіг вище за частковий);
   *   3. як НЕ зробити N+1 при побудові шляхів.
   * ═══════════════════════════════════════════════════════════════════════════
   */
  async search(userId: string, householdId: string, rawQuery: string, limit = 30) {
    await this.access.requireAccess(userId, householdId);

    const query = rawQuery.trim();
    if (query.length < 2) {
      // Пошук по одній літері поверне пів бази й нічого не дасть користувачу.
      // Порожня відповідь тут — це не помилка, а свідомий продуктовий вибір.
      return { query, results: [] };
    }

    const pattern = `%${query}%`;

    /*
     * ── ЧОМУ ILIKE, А НЕ ПОВНОТЕКСТОВИЙ ПОШУК ──────────────────────────────
     *
     * to_tsvector/to_tsquery шукають ПО СЛОВАХ зі стемінгом. Для української
     * в Postgres немає вбудованого словника, тому «скотча» не знайдеться за
     * запитом «скотч». Плюс повнотекстовий пошук не знаходить підрядок
     * усередині слова, а люди шукають саме так: «конс» → «консервація».
     *
     * Тому: ILIKE '%…%' + GIN-індекс з pg_trgm (див. prisma/sql/extras.sql).
     * Trigram розбиває рядок на трійки символів і індексує їх — саме це
     * дозволяє швидко шукати підрядок.
     *
     * Коли варто перейти на tsvector: коли даних мільйони і потрібне
     * справжнє ранжування за релевантністю тексту. Для домашнього трекера
     * на тисячі речей — надлишково.
     *
     * ⚠️ SQL-ІНʼЄКЦІЯ. Значення тут підставляються ПАРАМЕТРАМИ ($1, $2…),
     * а не склеюванням рядків. Саме параметризація — захист від ін'єкції.
     * Не «санітизація», не екранування лапок вручну. Якби ми писали
     * $queryRawUnsafe(`... ILIKE '%${query}%'`), то запит `'; DROP TABLE items; --`
     * зробив би саме те, що ти подумала.
     */
    const rows = await this.prisma.$queryRaw<SearchRow[]>`
      SELECT
        i.id,
        i.name,
        i.description,
        i.quantity,
        i.unit,
        i."photoPath",
        i."locationId",
        l.name AS "locationName",
        c.name AS "categoryName",
        c.icon AS "categoryIcon",
        -- Ранжування: точний збіг > збіг з початку > будь-де в назві >
        -- збіг в описі. Без цього «скотч» показував би «двосторонній скотч»
        -- вище за просто «Скотч», і це дратує.
        CASE
          WHEN lower(i.name) = lower(${query})            THEN 100
          WHEN lower(i.name) LIKE lower(${query} || '%')  THEN 80
          WHEN i.name ILIKE ${pattern}                    THEN 60
          WHEN i.description ILIKE ${pattern}             THEN 30
          ELSE 10
        END AS rank
      FROM items i
      LEFT JOIN locations  l ON l.id = i."locationId"
      LEFT JOIN categories c ON c.id = i."categoryId"
      WHERE i."householdId" = ${householdId}::uuid   -- ← авторизація прямо в запиті
        AND i."deletedAt" IS NULL
        AND (
          i.name ILIKE ${pattern}
          OR i.description ILIKE ${pattern}
          OR i.notes ILIKE ${pattern}
          OR l.name ILIKE ${pattern}      -- знайти все, що лежить у «тумбочці»
          OR c.name ILIKE ${pattern}      -- або все з категорії «консервація»
        )
      ORDER BY rank DESC, i.name ASC
      LIMIT ${limit}
    `;

    /*
     * ── ЯК НЕ ЗРОБИТИ N+1 ПРИ ПОБУДОВІ ШЛЯХІВ ──────────────────────────────
     *
     * Наївно: для кожного результату викликати getPath() →
     *   30 результатів = 30 рекурсивних CTE. Це і є N+1, просто дорожчий
     *   за звичайний, бо кожен запит рекурсивний.
     *
     * Правильно: зібрати всі унікальні locationId і побудувати ВСІ шляхи
     * ОДНИМ запитом. Кількість запитів на ендпойнт має бути константою,
     * а не залежати від розміру відповіді.
     */
    const locationIds = [...new Set(rows.map((row) => row.locationId).filter(Boolean))] as string[];
    const paths = await this.buildPaths(householdId, locationIds);

    return {
      query,
      results: rows.map((row) => ({
        id: row.id,
        name: row.name,
        description: row.description,
        quantity: Number(row.quantity),
        unit: row.unit,
        photoUrl: publicUrl(row.photoPath),
        photoThumbUrl: row.photoPath
          ? publicUrl(row.photoPath.replace(/\.webp$/, '_thumb.webp'))
          : null,
        category: row.categoryName ? { name: row.categoryName, icon: row.categoryIcon } : null,
        location: row.locationId
          ? {
              id: row.locationId,
              name: row.locationName,
              // Той самий рядок, який бачить тато: «Кухня / Тумбочка права нижня / Біла коробка»
              path: paths.get(row.locationId) ?? row.locationName ?? '',
            }
          : null,
      })),
    };
  }

  /**
   * Повні шляхи для БАГАТЬОХ локацій одним рекурсивним CTE.
   *
   * Ключова відмінність від getPath(): якірна частина бере не одну локацію,
   * а всі одразу (`= ANY(...)`), і тягне за собою колонку `leaf` —
   * «для якого саме листка ми зараз піднімаємось угору».
   * Наприкінці string_agg склеює назви від кореня до листка.
   *
   * Це типовий прийом: «зробити те саме, але пакетно». Так само працює
   * DataLoader у GraphQL і `include` у Prisma.
   */
  private async buildPaths(householdId: string, locationIds: string[]): Promise<Map<string, string>> {
    if (locationIds.length === 0) return new Map();

    const rows = await this.prisma.$queryRaw<Array<{ leaf: string; path: string }>>`
      WITH RECURSIVE ancestry AS (
        SELECT id AS leaf, id, name, "parentId", 1 AS depth
          FROM locations
         WHERE id = ANY(${locationIds}::uuid[])
           AND "householdId" = ${householdId}::uuid

        UNION ALL

        SELECT a.leaf, l.id, l.name, l."parentId", a.depth + 1
          FROM locations l
          JOIN ancestry a ON l.id = a."parentId"
         WHERE a.depth < 20
      )
      SELECT leaf, string_agg(name, ' / ' ORDER BY depth DESC) AS path
        FROM ancestry
       GROUP BY leaf
    `;

    return new Map(rows.map((row) => [row.leaf, row.path]));
  }
}
