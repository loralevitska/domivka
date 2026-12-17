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

  async search(userId: string, householdId: string, rawQuery: string, limit = 30) {
    await this.access.requireAccess(userId, householdId);

    const query = rawQuery.trim();
    if (query.length < 2) {
      return { query, results: [] };
    }

    const pattern = `%${query}%`;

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
      LEFT JOIN categories p ON p.id = c."parentId"
      WHERE i."householdId" = ${householdId}::uuid   -- ← авторизація прямо в запиті
        AND i."deletedAt" IS NULL
        AND (
          i.name ILIKE ${pattern}
          OR i.description ILIKE ${pattern}
          OR i.notes ILIKE ${pattern}
          OR l.name ILIKE ${pattern}      -- знайти все, що лежить у «тумбочці»
          OR c.name ILIKE ${pattern}      -- або все з категорії «консервація»
          OR p.name ILIKE ${pattern}
        )
      ORDER BY rank DESC, i.name ASC
      LIMIT ${limit}
    `;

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
              path: paths.get(row.locationId) ?? row.locationName ?? '',
            }
          : null,
      })),
    };
  }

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
