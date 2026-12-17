'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';

import { CategoryCreateForm, CategoryManager } from '@/components/category-manager';
import { ItemGrid } from '@/components/item-card';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { useHousehold } from '@/lib/household-context';
import { useCategoryContents } from '@/lib/queries';
import { useI18n } from '@/i18n/i18n-context';

export default function CategoryPage() {
  const { t } = useI18n();
  const params = useParams<{ categoryId: string }>();
  const { householdId } = useHousehold();

  const { data, isLoading, isError, refetch } = useCategoryContents(householdId, params.categoryId);

  if (isLoading) return <LoadingState />;
  if (isError) return <ErrorState onRetry={() => void refetch()} />;
  if (!data || !householdId) return null;

  const { category, children } = data;

  return (
    <div className="space-y-6">
      <nav aria-label="Хлібні крихти" className="break-words text-sm text-sage-200">
        <Link href="/categories" className="hover:text-honey-500">
          {t('categories.title')}
        </Link>
        <span aria-hidden> / </span>
        {category.parent ? (
          <>
            <Link href={`/categories/${category.parent.id}`} className="hover:text-honey-500">
              {category.parent.name}
            </Link>
            <span aria-hidden> / </span>
          </>
        ) : null}
        <span className="text-cream">{category.name}</span>
      </nav>

      <header className="flex items-center gap-3">
        <span aria-hidden className="text-3xl">
          {category.icon ?? '📦'}
        </span>
        <h1 className="min-w-0 break-words text-2xl font-semibold tracking-tight">{category.name}</h1>
      </header>

      <CategoryManager
        key={category.id}
        householdId={householdId}
        category={category}
        hasSubcategories={children.length > 0}
      />

      {category.parent === null ? (
        <section className="space-y-3">
          <h2 className="text-lg font-medium">{t('categories.subcategories')}</h2>
          {children.length > 0 ? (
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {children.map((child) => (
                <li key={child.id} className="min-w-0">
                  <Link
                    href={`/categories/${child.id}`}
                    className="card flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-forest-700/40"
                  >
                    <span aria-hidden className="text-xl">
                      {child.icon ?? '📦'}
                    </span>
                    <span className="flex-1 truncate">{child.name}</span>
                    {child.itemsCount > 0 ? (
                      <span className="chip shrink-0 tabular-nums">{child.itemsCount}</span>
                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
          <CategoryCreateForm key={category.id} householdId={householdId} parentId={category.id} />
        </section>
      ) : null}

      {data.items.length > 0 ? (
        <ItemGrid items={data.items} householdId={householdId} />
      ) : (
        <EmptyState
          icon="🗂️"
          title={t('categories.empty')}
          action={
            <Link href="/items/new" className="btn-primary">
              + {t('nav.addItem')}
            </Link>
          }
        />
      )}
    </div>
  );
}
