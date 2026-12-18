import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { HouseholdAccessService } from '../households/household-access.service';
import { mapItem, mapPhoto } from '../items/item.mapper';
import type { CreateLocationDto, UpdateLocationDto } from './locations.dto';

export interface LocationNode {
  id: string;
  name: string;
  kind: string;
  icon: string | null;
  photoPath: string | null;
  photoUrl: string | null;
  photoThumbUrl: string | null;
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

  async tree(userId: string, householdId: string): Promise<LocationNode[]> {
    await this.access.requireAccess(userId, householdId);

    const locations = await this.prisma.location.findMany({
      where: { householdId },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: {
        _count: { select: { items: { where: { deletedAt: null } } } },
      },
    });

    const byId = new Map<string, LocationNode>();
    for (const location of locations) {
      byId.set(location.id, {
        id: location.id,
        name: location.name,
        kind: location.kind,
        icon: location.icon,
        ...mapPhoto(location.photoPath),
        sortOrder: location.sortOrder,
        itemsCount: location._count.items,
        children: [],
      });
    }

    const roots: LocationNode[] = [];
    for (const location of locations) {
      const node = byId.get(location.id)!;
      if (location.parentId) {
        byId.get(location.parentId)?.children.push(node) ?? roots.push(node);
      } else {
        roots.push(node);
      }
    }

    return roots;
  }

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
      include: { category: { include: { parent: true } }, location: true },
    });

    return {
      location: {
        id: location.id,
        name: location.name,
        kind: location.kind,
        icon: location.icon,
        ...mapPhoto(location.photoPath),
      },
      path,
      children: children.map((child) => ({
        id: child.id,
        name: child.name,
        kind: child.kind,
        icon: child.icon,
        ...mapPhoto(child.photoPath),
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

    const location = await this.prisma.location.create({
      data: {
        householdId,
        name: dto.name,
        kind: dto.kind,
        parentId: dto.parentId ?? null,
        icon: dto.icon ?? null,
        photoPath: dto.photoPath ?? null,
        sortOrder: dto.sortOrder,
      },
    });

    return { ...location, ...mapPhoto(location.photoPath) };
  }

  async update(userId: string, householdId: string, locationId: string, dto: UpdateLocationDto) {
    await this.access.requireAccess(userId, householdId);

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
        ...(dto.photoPath !== undefined ? { photoPath: dto.photoPath } : {}),
        ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
        ...(dto.parentId !== undefined ? { parentId: dto.parentId } : {}),
      },
    });

    if (result.count === 0) {
      throw new NotFoundException({ error: 'NOT_FOUND', message: 'Місце не знайдено' });
    }

    const location = await this.prisma.location.findFirstOrThrow({
      where: { id: locationId, householdId },
    });

    return { ...location, ...mapPhoto(location.photoPath) };
  }

  async remove(userId: string, householdId: string, locationId: string) {
    await this.access.requireAccess(userId, householdId);

    const result = await this.prisma.location.deleteMany({ where: { id: locationId, householdId } });

    if (result.count === 0) {
      throw new NotFoundException({ error: 'NOT_FOUND', message: 'Місце не знайдено' });
    }

    return { ok: true };
  }
}
