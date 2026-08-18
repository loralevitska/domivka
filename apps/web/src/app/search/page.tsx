'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useState } from 'react';

import { SearchBox } from '@/components/search-box';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { useI18n } from '@/i18n/i18n-context';
import { useHousehold } from '@/lib/household-context';
import { useSearch } from '@/lib/queries';

/**
 * ═════════════════════════════════════════════════════════════════════════════
 *  ПОШУК — ГОЛОВНИЙ ЕКРАН ЗАСТОСУНКУ
 *
 *  Саме той сценарій, заради якого все будувалось:
 *      ввела «скотч» → «Кухня / Тумбочка права нижня / Біла коробка».
 *
 *  ── ПРО useSearchParams І Suspense ────────────────────────────────────────
 *  useSearchParams у Next 15 вимагає, щоб компонент був загорнутий у
 *  <Suspense>. Це не примха: параметри запиту відомі лише в браузері, тому
 *  Next має вміти віддати статичну оболонку сторінки, а вміст «допливе»
 *  потім. Без Suspense збірка впаде з CSR-bailout помилкою — і це саме той
 *  випадок, коли повідомлення фреймворка треба читати, а не гуглити обхід.
 *
 *  Заодно це жива ілюстрація streaming + Suspense: каркас показуємо одразу,
 *  повільну частину підвантажуємо.
 * ═════════════════════════════════════════════════════════════════════════════
 */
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

  /**
   * ⚠️ useCallback ТУТ ПОТРІБЕН ОБʼЄКТИВНО, а не «про всяк випадок».
   *
   * Функція йде пропом у <SearchBox>, а там вона стоїть у масиві залежностей
   * useEffect з debounce. Якби ми передавали новий літерал функції на кожен
   * рендер, ефект перезапускався б щоразу, таймер скидався б — і запит
   * не полетів би НІКОЛИ.
   *
   * Це і є правило: мемоізуй те, що потрапляє в залежності хуків або
   * в React.memo-компоненти. Решту — не чіпай, поки профайлер не покаже
   * проблему.
   */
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

      {/* isFetching, а не isLoading: isLoading — тільки перше завантаження.
          Ми ж хочемо показувати індикатор і при уточненні запиту,
          коли старі результати вже на екрані (placeholderData). */}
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
                        {result.category?.icon ?? '📦'}
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <Link href={`/items/${result.id}`} className="font-medium hover:text-honey-500">
                        {result.name}
                      </Link>

                      <p className="mt-0.5 text-sm text-sage-200 tabular-nums">
                        {result.quantity} {result.unit}
                      </p>

                      {/* ⬇️ ЦЕ ТОЙ САМИЙ РЯДОК, ЗАРАДИ ЯКОГО ВЕСЬ ПРОЄКТ.
                          Повний шлях збирається рекурсивним CTE на бекенді:
                          apps/api/src/search/search.service.ts → buildPaths() */}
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
