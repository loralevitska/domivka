'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';

import { CategoryManager } from '@/components/category-manager';
import { ItemGrid } from '@/components/item-card';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { useHousehold } from '@/lib/household-context';
import { useCategoryContents } from '@/lib/queries';
import { useI18n } from '@/i18n/i18n-context';

/**
 * ВМІСТ КАТЕГОРІЇ.
 * Той самий сценарій, що ти описувала: «заходжу в Консервацію і бачу —
 * компот 1 банка, кукурудза 2 банки, аджика 1 банка».
 */
export default function CategoryPage() {
  const { t } = useI18n();
  const params = useParams<{ categoryId: string }>();
  const { householdId } = useHousehold();

  const { data, isLoading, isError, refetch } = useCategoryContents(householdId, params.categoryId);

  if (isLoading) return <LoadingState />;
  if (isError) return <ErrorState onRetry={() => void refetch()} />;
  if (!data || !householdId) return null;

  return (
    <div className="space-y-6">
      <nav aria-label="Хлібні крихти" className="text-sm text-sage-200">
        <Link href="/categories" className="hover:text-honey-500">
          {t('categories.title')}
        </Link>
        <span aria-hidden> / </span>
        <span className="text-cream">{data.category.name}</span>
      </nav>

      <header className="flex items-center gap-3">
        <span aria-hidden className="text-3xl">
          {data.category.icon ?? '📦'}
        </span>
        <h1 className="text-2xl font-semibold tracking-tight">{data.category.name}</h1>
      </header>

      <CategoryManager householdId={householdId} category={data.category} />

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
