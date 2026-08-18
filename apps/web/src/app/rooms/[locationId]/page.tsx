'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';

import { ItemGrid } from '@/components/item-card';
import { LocationManager } from '@/components/location-manager';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { useHousehold } from '@/lib/household-context';
import { useLocationContents } from '@/lib/queries';
import { useI18n } from '@/i18n/i18n-context';

/**
 * ВМІСТ МІСЦЯ.
 *
 * useParams() замість пропа params — навмисно. У Next 15 `params` у
 * серверних компонентах став асинхронним (Promise), а цей компонент
 * клієнтський, бо йому потрібні хуки React Query. useParams() — рівно
 * той інструмент, який для цього призначений, і він не залежить від того,
 * як фреймворк передає параметри цього тижня.
 */
export default function LocationPage() {
  const { t } = useI18n();
  const params = useParams<{ locationId: string }>();
  const { householdId } = useHousehold();

  const { data, isLoading, isError, refetch } = useLocationContents(householdId, params.locationId);

  if (isLoading) return <LoadingState />;
  if (isError) return <ErrorState onRetry={() => void refetch()} />;
  if (!data || !householdId) return null;

  return (
    <div className="space-y-6">
      {/*
        ХЛІБНІ КРИХТИ.
        Шлях приходить з бекенду вже зібраним рекурсивним CTE
        (locations.service.ts → getPath). Фронт його тільки показує —
        і це правильний розподіл: логіка дерева живе там, де дані.

        <nav aria-label="Хлібні крихти"> — стандартний спосіб позначити
        такий блок для скрінрідера.
      */}
      <nav aria-label="Хлібні крихти" className="flex flex-wrap items-center gap-1 text-sm text-sage-200">
        <Link href="/rooms" className="hover:text-honey-500">
          {t('rooms.title')}
        </Link>
        {data.path.map((step, index) => (
          <span key={step.id} className="flex items-center gap-1">
            <span aria-hidden>/</span>
            {index === data.path.length - 1 ? (
              // Останній елемент — це поточна сторінка, посилання на себе
              // не має сенсу й заплутує при навігації з клавіатури.
              <span className="text-cream">{step.name}</span>
            ) : (
              <Link href={`/rooms/${step.id}`} className="hover:text-honey-500">
                {step.name}
              </Link>
            )}
          </span>
        ))}
      </nav>

      <header className="flex items-center gap-3">
        <span aria-hidden className="text-3xl">
          {data.location.icon ?? '📦'}
        </span>
        <h1 className="text-2xl font-semibold tracking-tight">{data.location.name}</h1>
      </header>

      {/*
        Батько — це передостанній елемент шляху: path іде від кореня до
        поточної локації включно. Потрібен, щоб після видалення повернутись
        на рівень вище, а не на сторінку, якої вже немає.
        ?? null — бо для кімнати верхнього рівня батька немає, і тоді
        повертаємось у список кімнат.
      */}
      <LocationManager
        householdId={householdId}
        location={data.location}
        parentId={data.path.length > 1 ? (data.path[data.path.length - 2]?.id ?? null) : null}
      />

      {data.children.length > 0 ? (
        <section>
          <h2 className="mb-3 text-lg font-medium">Усередині</h2>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {data.children.map((child) => (
              <li key={child.id}>
                <Link href={`/rooms/${child.id}`} className="card flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-forest-700/40">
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
        </section>
      ) : null}

      <section>
        <h2 className="mb-3 text-lg font-medium">
          Речі{' '}
          <span className="text-sm font-normal text-sage-200">
            (разом із тим, що лежить глибше)
          </span>
        </h2>

        {data.items.length > 0 ? (
          <ItemGrid items={data.items} householdId={householdId} showLocation={false} />
        ) : (
          <EmptyState
            icon="🕳️"
            title={t('rooms.empty')}
            action={
              <Link href="/items/new" className="btn-primary">
                + {t('nav.addItem')}
              </Link>
            }
          />
        )}
      </section>
    </div>
  );
}
