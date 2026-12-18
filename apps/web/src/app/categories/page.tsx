'use client';

import Link from 'next/link';

import { CategoryCreateForm } from '@/components/category-manager';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { useHousehold } from '@/lib/household-context';
import { nestCategories } from '@/lib/nest-categories';
import { useCategories } from '@/lib/queries';
import { useI18n } from '@/i18n/i18n-context';

export default function CategoriesPage() {
  const { t } = useI18n();
  const { householdId } = useHousehold();
  const { data, isLoading, isError, refetch } = useCategories(householdId);
  const topLevel = nestCategories(data ?? []);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">{t('categories.title')}</h1>
        <p className="mt-1 text-sage-200">{t('categories.subtitle')}</p>
      </header>

      {householdId ? <CategoryCreateForm householdId={householdId} /> : null}

      {isLoading ? <LoadingState /> : null}
      {isError ? <ErrorState onRetry={() => void refetch()} /> : null}

      {data ? (
        data.length === 0 ? (
          <EmptyState icon="🗂️" title={t('categories.empty')} />
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {topLevel.map((category) => (
              <li key={category.id} className="card flex flex-col">
                <Link
                  href={`/categories/${category.id}`}
                  className="flex min-h-[104px] flex-1 flex-col rounded-2xl p-4 hover:bg-forest-700/40"
                >
                  <span aria-hidden className="text-2xl">
                    {category.icon ?? '📦'}
                  </span>
                  <span className="mt-2">
                    <span className="block truncate font-medium">{category.name}</span>
                    <span className="text-sm text-sage-200 tabular-nums">
                      {category.itemsCount}
                    </span>
                  </span>
                </Link>
                {category.subcategories.length > 0 ? (
                  <ul className="px-1 pb-1">
                    {category.subcategories.map((subcategory) => (
                      <li key={subcategory.id}>
                        <Link
                          href={`/categories/${subcategory.id}`}
                          className="flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm hover:bg-forest-700/40"
                        >
                          <span aria-hidden>{subcategory.icon ?? '📦'}</span>
                          <span className="truncate">{subcategory.name}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        )
      ) : null}
    </div>
  );
}
