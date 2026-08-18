'use client';

import { useState, type FormEvent } from 'react';

import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { useHousehold } from '@/lib/household-context';
import {
  useAddToShoppingList,
  useMarkPurchased,
  useRemoveShoppingItem,
  useShoppingList,
  useToggleShoppingItem,
} from '@/lib/queries';
import { useI18n } from '@/i18n/i18n-context';

/**
 * ═════════════════════════════════════════════════════════════════════════════
 *  СПИСОК ПОКУПОК
 *
 *  Найцікавіше тут — оптимістичні оновлення чекбоксів.
 *  Сценарій: людина в магазині, інтернет ледь дихає. Якщо чекати відповіді
 *  сервера на кожну позначку, застосунок здаватиметься зламаним.
 *  Тому позначка ставиться миттєво, а при помилці ВІДКОЧУЄТЬСЯ.
 *
 *  Уся механіка (cancelQueries → знімок → оптимістичний стан → відкат →
 *  інвалідація) розписана в lib/queries.ts → useToggleShoppingItem.
 * ═════════════════════════════════════════════════════════════════════════════
 */
export default function ShoppingListPage() {
  const { t } = useI18n();
  const { householdId } = useHousehold();

  const { data, isLoading, isError, refetch } = useShoppingList(householdId);
  const addItem = useAddToShoppingList(householdId ?? '');
  const toggle = useToggleShoppingItem(householdId ?? '');
  const remove = useRemoveShoppingItem(householdId ?? '');
  const markPurchased = useMarkPurchased(householdId ?? '');

  const [draft, setDraft] = useState('');

  function handleAdd(event: FormEvent): void {
    event.preventDefault();
    const name = draft.trim();
    if (!name) return;

    addItem.mutate({ customName: name, quantity: 1, unit: 'шт' });

    // Очищаємо поле одразу, не чекаючи відповіді. Якщо запит упаде,
    // React Query покаже помилку — але набирати заново не доведеться,
    // бо позиція вже показана оптимістично на рівні кешу списку.
    setDraft('');
  }

  const pending = data?.items.filter((entry) => !entry.isDone) ?? [];
  const done = data?.items.filter((entry) => entry.isDone) ?? [];

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">{t('shopping.title')}</h1>
      </header>

      <form onSubmit={handleAdd} className="flex gap-2">
        <input
          className="input flex-1"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={t('shopping.placeholder')}
          aria-label={t('shopping.add')}
          maxLength={120}
        />
        <button type="submit" className="btn-primary px-5" disabled={!draft.trim() || addItem.isPending}>
          +
        </button>
      </form>

      {isLoading ? <LoadingState /> : null}
      {isError ? <ErrorState onRetry={() => void refetch()} /> : null}

      {data ? (
        data.items.length === 0 ? (
          <EmptyState icon="🛒" title={t('shopping.empty')} />
        ) : (
          <>
            <ul className="card divide-y divide-forest-700/70">
              {pending.map((entry) => (
                <li key={entry.id} className="flex items-center gap-3 px-4 py-3">
                  {/*
                    <label> обгортає чекбокс і текст: тап по назві теж
                    перемикає позначку. На телефоні влучити в саму галочку
                    18×18 px майже неможливо.
                  */}
                  <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-3">
                    <input
                      type="checkbox"
                      checked={entry.isDone}
                      onChange={(event) => toggle.mutate({ entryId: entry.id, isDone: event.target.checked })}
                      className="h-5 w-5 shrink-0 accent-honey-500"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{entry.name}</span>
                      {entry.location ? (
                        <span className="block truncate text-xs text-sage-200">📍 {entry.location.name}</span>
                      ) : null}
                    </span>
                    <span className="chip shrink-0 tabular-nums">
                      {entry.quantity} {entry.unit}
                    </span>
                  </label>

                  {entry.itemId ? (
                    <button
                      type="button"
                      onClick={() => markPurchased.mutate({ entryId: entry.id })}
                      // title для миші, aria-label для скрінрідера.
                      // Кнопка з одного емодзі без назви — німа кнопка.
                      title={t('shopping.markBought')}
                      aria-label={`${t('shopping.markBought')}: ${entry.name}`}
                      className="btn-quiet px-2"
                    >
                      ✅
                    </button>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => remove.mutate(entry.id)}
                    aria-label={`${t('common.delete')}: ${entry.name}`}
                    className="btn-quiet px-2 text-sage-200"
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>

            {done.length > 0 ? (
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-medium">{t('shopping.bought')}</h2>
                  <button
                    type="button"
                    className="btn-quiet text-sm"
                    onClick={() => {
                      if (!householdId) return;
                      void fetch(`/api/households/${householdId}/shopping-list/clear-done`, {
                        method: 'POST',
                        credentials: 'include',
                      }).then(() => refetch());
                    }}
                  >
                    {t('shopping.clearDone')}
                  </button>
                </div>

                <ul className="card divide-y divide-forest-700/70 opacity-60">
                  {done.map((entry) => (
                    <li key={entry.id} className="flex items-center gap-3 px-4 py-3">
                      <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-3">
                        <input
                          type="checkbox"
                          checked
                          onChange={() => toggle.mutate({ entryId: entry.id, isDone: false })}
                          className="h-5 w-5 shrink-0 accent-honey-500"
                        />
                        <span className="flex-1 truncate line-through">{entry.name}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </>
        )
      ) : null}
    </div>
  );
}
