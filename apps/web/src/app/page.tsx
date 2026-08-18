'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { SearchBox } from '@/components/search-box';
import { ItemGrid } from '@/components/item-card';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { useI18n } from '@/i18n/i18n-context';
import { useHousehold } from '@/lib/household-context';
import { useStats } from '@/lib/queries';

/**
 * ГОЛОВНА.
 *
 * Порядок блоків обраний під головний сценарій: людина відкриває застосунок,
 * бо ЩОСЬ ШУКАЄ. Тому пошук — найперший елемент, ще до статистики.
 * Це і є «user-friendly» у прикладному сенсі: не «красиво», а «найчастіша
 * дія доступна за нуль кліків».
 */
export default function DashboardPage() {
  const { t } = useI18n();
  const router = useRouter();
  const { householdId, user } = useHousehold();
  const { data, isLoading, isError, refetch } = useStats(householdId);

  const [query, setQuery] = useState('');

  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-2xl font-semibold tracking-tight">
          {t('dashboard.greeting')}, {user?.name} 👋
        </h1>
        <p className="mt-1 text-sage-200">{t('app.tagline')}</p>

        <div className="mt-4">
          <SearchBox
            value={query}
            onDebouncedChange={(value) => {
              setQuery(value);
              // Перекидаємо на сторінку пошуку, щойно набралось 2+ символи.
              // Пошук у нас — окремий маршрут, а не модалка: так посилання
              // на результат можна переслати («ось де лежить кетчуп»).
              if (value.trim().length >= 2) {
                router.push(`/search?q=${encodeURIComponent(value.trim())}`);
              }
            }}
            placeholder={t('search.placeholder')}
          />
        </div>
      </section>

      {isLoading ? <LoadingState /> : null}
      {isError ? <ErrorState onRetry={() => void refetch()} /> : null}

      {data ? (
        <>
          <section className="grid grid-cols-2 gap-3">
            <StatCard value={data.itemsCount} label={t('dashboard.itemsCount')} icon="📦" />
            <StatCard value={data.locationsCount} label={t('dashboard.placesCount')} icon="🚪" />
          </section>

          {data.lowStock.length > 0 ? (
            <section>
              <h2 className="mb-3 text-lg font-medium">{t('dashboard.lowStock')}</h2>
              <ul className="card divide-y divide-forest-700/70">
                {data.lowStock.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={`/items/${item.id}`}
                      className="flex min-h-12 items-center justify-between gap-3 px-4 py-3 hover:bg-forest-700/30"
                    >
                      <span className="truncate">{item.name}</span>
                      <span className="chip shrink-0 tabular-nums">
                        {item.quantity} {item.unit}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section>
            <h2 className="mb-3 text-lg font-medium">{t('dashboard.recent')}</h2>

            {data.recent.length > 0 && householdId ? (
              <ItemGrid items={data.recent} householdId={householdId} />
            ) : (
              // Порожній стан завжди каже, ЩО зробити далі, а не просто
              // «даних немає». Без цієї кнопки людина закриє застосунок.
              <EmptyState
                icon="🌿"
                title={t('dashboard.emptyTitle')}
                text={t('dashboard.emptyText')}
                action={
                  <Link href="/items/new" className="btn-primary">
                    + {t('nav.addItem')}
                  </Link>
                }
              />
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}

function StatCard({ value, label, icon }: { value: number; label: string; icon: string }) {
  return (
    <div className="card p-4">
      <div aria-hidden className="text-xl">
        {icon}
      </div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      <div className="text-sm text-sage-200">{label}</div>
    </div>
  );
}
