import type { CategorySummary } from './types';

export function nestCategories(
  categories: CategorySummary[],
): Array<CategorySummary & { subcategories: CategorySummary[] }> {
  return categories
    .filter((category) => category.parentId === null)
    .map((category) => ({
      ...category,
      subcategories: categories.filter(({ parentId }) => parentId === category.id),
    }));
}
