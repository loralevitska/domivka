'use client';

import { useState, type FormEvent } from 'react';

import { ApiError } from '@/lib/api-client';
import { useAddPurchase, useRemovePurchase } from '@/lib/queries';
import { useI18n } from '@/i18n/i18n-context';
import type { PurchaseResponse } from '@/lib/types';

export function PurchaseEditor({
  householdId,
  itemId,
  purchases,
  defaultUnit,
  locale,
}: {
  householdId: string;
  itemId: string;
  purchases: PurchaseResponse[];
  defaultUnit: string;
  locale: 'uk' | 'en';
}) {
  const { t } = useI18n();

  const addPurchase = useAddPurchase(householdId, itemId);
  const removePurchase = useRemovePurchase(householdId, itemId);

  const [open, setOpen] = useState(false);
  const [shopName, setShopName] = useState('');
  const [url, setUrl] = useState('');
  const [price, setPrice] = useState('');
  const [amount, setAmount] = useState('');
  const [unit, setUnit] = useState(defaultUnit);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  function reset(): void {
    setShopName('');
    setUrl('');
    setPrice('');
    setAmount('');
    setUnit(defaultUnit);
    setNote('');
    setError(null);
  }

  function handleSubmit(event: FormEvent): void {
    event.preventDefault();
    setError(null);

    if (!shopName.trim() && !url.trim() && !price) {
      setError('Заповніть хоча б магазин, посилання або ціну');
      return;
    }

    addPurchase.mutate(
      {
        shopName: shopName.trim() || undefined,
        url: url.trim() ? normalizeUrl(url.trim()) : undefined,
        price: price === '' ? undefined : Number(price),
        currency: 'UAH',
        amount: amount === '' ? undefined : Number(amount),
        unit: unit || undefined,
        note: note.trim() || undefined,
      },
      {
        onSuccess: () => {
          reset();
          setOpen(false);
        },
        onError: (mutationError) => {
          setError(
            mutationError instanceof ApiError
              ? (mutationError.details?.[0]?.message ?? mutationError.message)
              : 'Не вдалося зберегти',
          );
        },
      },
    );
  }

  return (
    <section className="card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-medium">{t('item.places')}</h2>
        <p className="text-xs text-sage-200">{t('item.placesHint')}</p>
      </div>

      {purchases.length > 0 ? (
        <ul className="mt-3 divide-y divide-forest-700/70">
          {purchases.map((purchase) => (
            <li key={purchase.id} className="py-3">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="font-medium">{purchase.shopName ?? '—'}</span>

                {purchase.price !== null ? (
                  <span className="tabular-nums">
                    {new Intl.NumberFormat(locale === 'uk' ? 'uk-UA' : 'en-US', {
                      style: 'currency',
                      currency: purchase.currency,
                      maximumFractionDigits: 2,
                    }).format(purchase.price)}
                  </span>
                ) : null}

                {purchase.amount !== null ? (
                  <span className="text-sm text-sage-200 tabular-nums">
                    за {purchase.amount} {purchase.unit ?? ''}
                  </span>
                ) : null}

                {purchase.pricePerUnit !== null ? (
                  <span className="chip">
                    {purchase.pricePerUnit} ₴ {t('item.pricePerUnit')}
                  </span>
                ) : null}

                <button
                  type="button"
                  onClick={() => removePurchase.mutate(purchase.id)}
                  aria-label={`${t('item.removePlace')}: ${purchase.shopName ?? purchase.url ?? ''}`}
                  className="btn-quiet ml-auto px-2 text-sage-200"
                >
                  ✕
                </button>
              </div>

              {purchase.note ? (
                <p className="mt-1 text-sm text-sage-200">{purchase.note}</p>
              ) : null}

              {purchase.url ? (
                <a
                  href={purchase.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-block max-w-full truncate text-sm text-honey-500 hover:underline"
                >
                  {t('item.openLink')} ↗ {prettyHost(purchase.url)}
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-sage-200">{t('item.noPurchases')}</p>
      )}

      {open ? (
        <form onSubmit={handleSubmit} className="mt-4 space-y-3 rounded-xl bg-forest-900/60 p-3">
          {error ? (
            <p role="alert" className="text-sm text-honey-400">
              {error}
            </p>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="p-shop">
                {t('item.shop')}
              </label>
              <input
                id="p-shop"
                className="input"
                value={shopName}
                onChange={(event) => setShopName(event.target.value)}
                placeholder="Епіцентр"
                autoComplete="off"
              />
            </div>

            <div>
              <label className="label" htmlFor="p-price">
                {t('item.price')}, ₴
              </label>
              <input
                id="p-price"
                className="input"
                inputMode="decimal"
                value={price}
                onChange={(event) => setPrice(event.target.value.replace(',', '.'))}
                placeholder="62.50"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="p-amount">
                {t('item.amount')}
              </label>
              <input
                id="p-amount"
                className="input"
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value.replace(',', '.'))}
                placeholder="1"
              />
            </div>

            <div>
              <label className="label" htmlFor="p-unit">
                {t('item.unit')}
              </label>
              <select
                id="p-unit"
                className="input"
                value={unit}
                onChange={(event) => setUnit(event.target.value)}
              >
                {['шт', 'кг', 'г', 'л', 'мл', 'м', 'упак', 'банка', 'пар'].map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="label" htmlFor="p-url">
              {t('item.link')}
            </label>
            <input
              id="p-url"
              className="input"
              // No type="url": native validation would reject addresses without a scheme,
              // which we accept and prefix with https://.
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="rozetka.com.ua/…"
              inputMode="url"
              autoCapitalize="off"
              autoCorrect="off"
            />
          </div>

          <div>
            <label className="label" htmlFor="p-note">
              {t('item.placeNote')}
            </label>
            <input
              id="p-note"
              className="input"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder={t('item.placeNotePlaceholder')}
              maxLength={500}
            />
          </div>

          <div className="flex gap-2">
            <button type="submit" className="btn-primary flex-1" disabled={addPurchase.isPending}>
              {addPurchase.isPending ? t('common.saving') : t('common.add')}
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                reset();
                setOpen(false);
              }}
            >
              {t('common.cancel')}
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className="btn-ghost mt-3 w-full sm:w-auto" onClick={() => setOpen(true)}>
          + {t('item.addPlace')}
        </button>
      )}
    </section>
  );
}

function normalizeUrl(value: string): string {
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

function prettyHost(value: string): string {
  try {
    return new URL(value).hostname.replace(/^www\./, '');
  } catch {
    // A malformed URL must not break rendering of the whole list.
    return '';
  }
}
