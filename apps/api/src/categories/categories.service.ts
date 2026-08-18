import { Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { HouseholdAccessService } from '../households/household-access.service';
import { mapItem } from '../items/item.mapper';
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
      // _count з фільтром — рахує тільки невидалені речі, і робить це в базі.
      // Альтернатива «дістати всі речі й порахувати в JS» тягне через мережу
      // мегабайти заради одного числа.
      include: { _count: { select: { items: { where: { deletedAt: null } } } } },
    });

    return categories.map((category) => ({
      id: category.id,
      name: category.name,
      slug: category.slug,
      icon: category.icon,
      itemsCount: category._count.items,
    }));
  }

  /** Вміст категорії: «зайшла в Консервацію — бачу компот 1, кукурудза 2…» */
  async contents(userId: string, householdId: string, categoryId: string) {
    await this.access.requireAccess(userId, householdId);

    const category = await this.prisma.category.findFirst({
      where: { id: categoryId, householdId },
    });
    if (!category) {
      throw new NotFoundException({ error: 'NOT_FOUND', message: 'Категорію не знайдено' });
    }

    const items = await this.prisma.item.findMany({
      where: { householdId, categoryId, deletedAt: null },
      orderBy: [{ name: 'asc' }],
      take: 300,
      include: { category: true, location: true },
    });

    return {
      category: { id: category.id, name: category.name, slug: category.slug, icon: category.icon },
      items: items.map(mapItem),
    };
  }

  async create(userId: string, householdId: string, dto: CreateCategoryDto) {
    await this.access.requireAccess(userId, householdId);

    return this.prisma.category.create({
      data: {
        householdId,
        name: dto.name,
        slug: dto.slug ?? this.slugify(dto.name),
        icon: dto.icon ?? null,
        sortOrder: dto.sortOrder,
      },
    });
    // Дубль slug → P2002 → 409 через AllExceptionsFilter. Знову без
    // попередньої перевірки «а чи існує»: покладаємось на @@unique.
  }

  async update(userId: string, householdId: string, categoryId: string, dto: UpdateCategoryDto) {
    await this.access.requireAccess(userId, householdId);

    const result = await this.prisma.category.updateMany({
      where: { id: categoryId, householdId },
      data: dto,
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

    // Речі не зникають: у схемі onDelete: SetNull — вони просто лишаються
    // без категорії. Це свідомий вибір на користь збереження даних.
    return { ok: true };
  }

  /**
   * Проста транслітерація кирилиці в латиницю для slug.
   * Навмисно без зовнішньої бібліотеки: 20 рядків проти ще однієї
   * залежності, яку доведеться оновлювати роками.
   */
  private slugify(input: string): string {
    const map: Record<string, string> = {
      а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ie', ж: 'zh',
      з: 'z', и: 'y', і: 'i', ї: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n',
      о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts',
      ч: 'ch', ш: 'sh', щ: 'shch', ь: '', ю: 'iu', я: 'ia',
    };

    const slug = input
      .toLowerCase()
      .split('')
      .map((char) => map[char] ?? char)
      .join('')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60);

    // Порожній slug (назва з самих емодзі) зламав би URL — підстраховуємось.
    return slug || `cat-${Date.now().toString(36)}`;
  }
}
