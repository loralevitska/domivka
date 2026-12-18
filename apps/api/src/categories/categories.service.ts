import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { HouseholdAccessService } from '../households/household-access.service';
import { mapItem } from '../items/item.mapper';
import { categorySlug, slugify } from './category-slug';
import type { CreateCategoryDto, UpdateCategoryDto } from './categories.dto';

@Injectable()
export class CategoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: HouseholdAccessService,
  ) {}

  async list(userId: string, householdId: string) {
    await this.access.requireAccess(userId, householdId);

    const categories = await this.prisma.category.findMany({
      where: { householdId },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { _count: { select: { items: { where: { deletedAt: null } } } } },
    });

    const subcategoryItems = new Map<string, number>();
    for (const { parentId, _count } of categories) {
      if (parentId) {
        subcategoryItems.set(parentId, (subcategoryItems.get(parentId) ?? 0) + _count.items);
      }
    }

    return categories.map((category) => ({
      id: category.id,
      name: category.name,
      slug: category.slug,
      icon: category.icon,
      parentId: category.parentId,
      itemsCount: category._count.items + (subcategoryItems.get(category.id) ?? 0),
    }));
  }

  async contents(userId: string, householdId: string, categoryId: string) {
    await this.access.requireAccess(userId, householdId);

    const category = await this.prisma.category.findFirst({
      where: { id: categoryId, householdId },
      include: {
        parent: { select: { id: true, name: true } },
        children: {
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
          include: { _count: { select: { items: { where: { deletedAt: null } } } } },
        },
      },
    });
    if (!category) {
      throw new NotFoundException({ error: 'NOT_FOUND', message: 'Категорію не знайдено' });
    }

    const items = await this.prisma.item.findMany({
      where: {
        householdId,
        categoryId: { in: [category.id, ...category.children.map((child) => child.id)] },
        deletedAt: null,
      },
      orderBy: [{ name: 'asc' }],
      take: 300,
      include: { category: { include: { parent: true } }, location: true },
    });

    return {
      category: {
        id: category.id,
        name: category.name,
        slug: category.slug,
        icon: category.icon,
        parent: category.parent,
      },
      children: category.children.map((child) => ({
        id: child.id,
        name: child.name,
        icon: child.icon,
        itemsCount: child._count.items,
      })),
      items: items.map(mapItem),
    };
  }

  async create(userId: string, householdId: string, dto: CreateCategoryDto) {
    await this.access.requireAccess(userId, householdId);

    const parentId = dto.parentId ?? null;
    if (parentId) await this.assertValidParent(householdId, parentId);

    return this.prisma.category.create({
      data: {
        householdId,
        parentId,
        name: dto.name,
        slug: categorySlug(parentId, dto.slug ?? slugify(dto.name)),
        icon: dto.icon ?? null,
        sortOrder: dto.sortOrder,
      },
    });
  }

  async update(userId: string, householdId: string, categoryId: string, dto: UpdateCategoryDto) {
    await this.access.requireAccess(userId, householdId);

    const category = await this.prisma.category.findFirst({
      where: { id: categoryId, householdId },
      select: { id: true, slug: true, parentId: true, _count: { select: { children: true } } },
    });
    if (!category) {
      throw new NotFoundException({ error: 'NOT_FOUND', message: 'Категорію не знайдено' });
    }

    if (dto.parentId) {
      if (dto.parentId === category.id) {
        throw new BadRequestException({
          error: 'INVALID_PARENT',
          message: 'Категорія не може бути підкатегорією самої себе',
        });
      }

      await this.assertValidParent(householdId, dto.parentId);

      if (category._count.children > 0) {
        throw new BadRequestException({
          error: 'INVALID_PARENT',
          message: 'Категорія з підкатегоріями не може сама стати підкатегорією',
        });
      }
    }

    const parentId = dto.parentId === undefined ? category.parentId : dto.parentId;
    const slug = dto.slug ?? category.slug.slice(category.slug.indexOf('/') + 1);

    const result = await this.prisma.category.updateMany({
      where: { id: categoryId, householdId },
      data: { ...dto, slug: categorySlug(parentId, slug) },
    });

    if (result.count === 0) {
      throw new NotFoundException({ error: 'NOT_FOUND', message: 'Категорію не знайдено' });
    }

    return this.prisma.category.findFirstOrThrow({ where: { id: categoryId, householdId } });
  }

  async remove(userId: string, householdId: string, categoryId: string) {
    await this.access.requireAccess(userId, householdId);

    const result = await this.prisma.category.deleteMany({ where: { id: categoryId, householdId } });
    if (result.count === 0) {
      throw new NotFoundException({ error: 'NOT_FOUND', message: 'Категорію не знайдено' });
    }

    return { ok: true };
  }

  private async assertValidParent(householdId: string, parentId: string): Promise<void> {
    const parent = await this.prisma.category.findFirst({
      where: { id: parentId, householdId },
      select: { parentId: true },
    });
    if (!parent) {
      throw new NotFoundException({ error: 'NOT_FOUND', message: 'Батьківську категорію не знайдено' });
    }
    if (parent.parentId) {
      throw new BadRequestException({
        error: 'INVALID_PARENT',
        message: 'Підкатегорія не може мати власних підкатегорій',
      });
    }
  }
}
