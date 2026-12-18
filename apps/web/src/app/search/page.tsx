'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useState } from 'react';

import { SearchBox } from '@/components/search-box';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { useI18n } from '@/i18n/i18n-context';
import { useHousehold } from '@/lib/household-context';
import { useSearch } from '@/lib/queries';
import { DEFAULT_ITEM_ICON } from '@/lib/item-icon';

export default function SearchPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <SearchPageContent />
    </Suspense>
  );
}

function SearchPageContent() {
  const { t } = useI18n();
  const { householdId } = useHousehold();
  const searchParams = useSearchParams();

  const [query, setQuery] = useState(searchParams.get('q') ?? '');

  // SearchBox uses this in its debounce effect dependencies, so it must stay stable.
  const handleChange = useCallback((value: string) => setQuery(value), []);

  const { data, isFetching, isError, refetch } = useSearch(householdId, query);

  const trimmed = query.trim();

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">{t('nav.search')}</h1>

      <SearchBox value={query} onDebouncedChange={handleChange} placeholder={t('search.placeholder')} autoFocus />

      {trimmed.length < 2 ? (
        <p className="px-1 text-sm text-sage-200">{t('search.hint')}</p>
      ) : null}

      {isError ? <ErrorState onRetry={() => void refetch()} /> : null}

      {/* isFetching, not isLoading, so refinements show progress over the previous results. */}
      {isFetching ? (
        <p className="px-1 text-sm text-sage-200" role="status">
          {t('common.loading')}
        </p>
      ) : null}

      {data && trimmed.length >= 2 ? (
        data.results.length === 0 ? (
          <EmptyState icon="🔍" title={t('search.nothing')} text={t('search.nothingHint')} />
        ) : (
          <>
            <p className="px-1 text-sm text-sage-200">
              {t('search.found')}: {data.results.length}
            </p>

            <ul className="space-y-3">
              {data.results.map((result) => (
                <li key={result.id} className="card p-4">
                  <div className="flex gap-3">
                    {result.photoUrl ? (
                      <img
                        src={result.photoThumbUrl ?? result.photoUrl}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        width={56}
                        height={56}
                        className="h-14 w-14 shrink-0 rounded-xl object-cover"
                      />
                    ) : (
                      <div aria-hidden className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-forest-900 text-xl">
                        {result.category?.icon ?? DEFAULT_ITEM_ICON}
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <Link href={`/items/${result.id}`} className="font-medium hover:text-honey-500">
                        {result.name}
                      </Link>

                      <p className="mt-0.5 text-sm text-sage-200 tabular-nums">
                        {result.quantity} {result.unit}
                      </p>

                      <p className="mt-2 rounded-xl bg-forest-900/70 px-3 py-2 text-sm">
                        <span className="text-sage-200">{t('search.whereIs')}: </span>
                        {result.location ? (
                          <Link href={`/rooms/${result.location.id}`} className="font-medium hover:text-honey-500">
                            📍 {result.location.path}
                          </Link>
                        ) : (
                          <span className="text-sage-200">{t('search.noLocation')}</span>
                        )}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )
      ) : null}
    </div>
  );
}
