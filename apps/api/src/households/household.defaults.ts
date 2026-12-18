import type { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';

import { categorySlug, slugify } from '../categories/category-slug';

interface DefaultCategory {
  name: string;
  slug: string;
  icon: string;
  subcategories?: Array<{ name: string; icon: string }>;
}

const DEFAULT_CATEGORIES: DefaultCategory[] = [
  { name: 'Продукти', slug: 'products', icon: '🥫' },
  {
    name: 'Консервація',
    slug: 'preserves',
    icon: '🍅',
    subcategories: [
      { name: 'Солодке', icon: '🍓' },
      { name: 'Солоне', icon: '🥒' },
    ],
  },
  {
    name: 'Крупи та бакалія',
    slug: 'grains',
    icon: '🌾',
    subcategories: [
      { name: 'Пшенична крупа', icon: '🥣' },
      { name: 'Мука', icon: '🥖' },
      { name: 'Цукор', icon: '🍬' },
      { name: 'Сіль', icon: '🧂' },
    ],
  },
  { name: 'Заморозка', slug: 'frozen', icon: '🧊' },
  { name: 'Посуд', slug: 'dishes', icon: '🍽️' },
  { name: 'Побутова хімія', slug: 'household-chemicals', icon: '🧴' },
  { name: 'Інструменти', slug: 'tools', icon: '🔧' },
  { name: 'Канцелярія', slug: 'stationery', icon: '✂️' },
  { name: 'Ліки', slug: 'medicine', icon: '💊' },
  {
    name: 'Одяг',
    slug: 'clothes',
    icon: '🧦',
    subcategories: [
      { name: 'Верхній одяг', icon: '🧥' },
      { name: 'Білизна', icon: '🩲' },
      { name: 'Взуття', icon: '👟' },
    ],
  },
  { name: 'Документи', slug: 'documents', icon: '📄' },
  { name: 'Інше', slug: 'other', icon: '📦' },
];

export const DEFAULT_LOCATIONS = [
  { name: 'Кухня', icon: '🍳' },
  { name: 'Вітальня', icon: '🛋️' },
  { name: 'Спальня', icon: '🛏️' },
  { name: 'Ванна', icon: '🛁' },
  { name: 'Комора', icon: '🚪' },
  { name: 'Балкон', icon: '🪴' },
] as const;

export async function createDefaultCategories(
  tx: Prisma.TransactionClient,
  householdId: string,
): Promise<void> {
  await tx.category.createMany({
    data: DEFAULT_CATEGORIES.flatMap(({ subcategories = [], ...category }, index) => {
      const id = randomUUID();

      return [
        { id, householdId, ...category, sortOrder: index },
        ...subcategories.map((subcategory, subIndex) => ({
          householdId,
          parentId: id,
          ...subcategory,
          slug: categorySlug(id, slugify(subcategory.name)),
          sortOrder: subIndex,
        })),
      ];
    }),
  });
}
