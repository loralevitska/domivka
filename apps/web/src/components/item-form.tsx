'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { api, ApiError } from '@/lib/api-client';
import { nestCategories } from '@/lib/nest-categories';
import { queryKeys, useCategories, useInvalidateItemViews, useLocationTree } from '@/lib/queries';
import { useI18n } from '@/i18n/i18n-context';
import type { ItemDetail, LocationNode } from '@/lib/types';

interface Props {
  householdId: string;
  item?: ItemDetail;
  onSaved?: () => void;
}

export function ItemForm({ householdId, item, onSaved }: Props) {
  const { t } = useI18n();
  const router = useRouter();
  const queryClient = useQueryClient();
  const invalidateItemViews = useInvalidateItemViews(householdId);

  const { data: categories } = useCategories(householdId);
  const { data: tree } = useLocationTree(householdId);

  const [name, setName] = useState(item?.name ?? '');
  const [description, setDescription] = useState(item?.description ?? '');
  const [quantity, setQuantity] = useState(String(item?.quantity ?? 1));
  const [unit, setUnit] = useState(item?.unit ?? 'шт');
  const [minQuantity, setMinQuantity] = useState(
    item?.minQuantity === null || item?.minQuantity === undefined ? '' : String(item.minQuantity),
  );
  const [categoryId, setCategoryId] = useState(item?.category?.id ?? '');
  const [locationId, setLocationId] = useState(item?.location?.id ?? '');
  const [notes, setNotes] = useState(item?.notes ?? '');

  const [photoPath, setPhotoPath] = useState<string | null>(item?.photoPath ?? null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(item?.photoUrl ?? null);

  const [places, setPlaces] = useState<PlaceDraft[]>([]);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isValid = name.trim().length > 0 && Number(quantity) >= 0;

  function updatePlace(key: string, patch: Partial<Omit<PlaceDraft, 'key'>>): void {
    setPlaces((previous) => previous.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  const flatLocations = flatten(tree ?? []);

  async function handlePhoto(file: File): Promise<void> {
    setError(null);

    if (!file.type.startsWith('image/')) {
      setError('Оберіть, будь ласка, зображення');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError('Файл завеликий — до 8 МБ');
      return;
    }

    setPhotoPreview(URL.createObjectURL(file));

    try {
      const uploaded = await api.upload(file);
      setPhotoPath(uploaded.photoPath);
      setPhotoPreview(uploaded.url);
    } catch (uploadError) {
      setError(uploadError instanceof ApiError ? uploadError.message : 'Не вдалося завантажити фото');
      setPhotoPreview(item?.photoUrl ?? null);
    }
  }

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);
    setSaving(true);

    try {
      const payload = {
        name: name.trim(),
        description: description.trim() || undefined,
        quantity: Number(quantity),
        unit,
        minQuantity: minQuantity === '' ? undefined : Number(minQuantity),
        categoryId: categoryId || null,
        locationId: locationId || null,
        notes: notes.trim() || undefined,
        photoPath,
      };

      if (item) {
        const updated = await api.patch<ItemDetail>(`/households/${householdId}/items/${item.id}`, {
          ...payload,
          version: item.version,
        });
        queryClient.setQueryData(queryKeys.item(householdId, item.id), updated);
        invalidateItemViews();
        onSaved?.();
      } else {
        const purchases = places
          .filter((place) => place.shopName.trim() || place.url.trim() || place.price)
          .map((place) => ({
            shopName: place.shopName.trim() || undefined,
            url: place.url.trim() ? normalizeUrl(place.url.trim()) : undefined,
            price: place.price === '' ? undefined : Number(place.price),
            currency: 'UAH',
            amount: Number(quantity),
            unit,
            note: place.note.trim() || undefined,
          }));

        const created = await api.post<ItemDetail>(`/households/${householdId}/items`, {
          ...payload,
          purchases,
        });
        invalidateItemViews();
        router.push(`/items/${created.id}`);
      }

      router.refresh();
    } catch (submitError) {
      if (submitError instanceof ApiError) {
        setError(
          submitError.isConflict
            ? submitError.message
            : (submitError.details?.[0]?.message ?? submitError.message),
        );
      } else {
        setError('Не вдалося зберегти');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {error ? (
        <p role="alert" className="rounded-xl border border-honey-600/50 bg-honey-500/10 px-4 py-3 text-sm">
          {error}
        </p>
      ) : null}

      <div>
        <label className="label" htmlFor="item-name">
          Назва *
        </label>
        <input
          id="item-name"
          className="input"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Скотч"
          required
          maxLength={120}
          autoComplete="off"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label className="label" htmlFor="item-quantity">
            {t('item.quantity')}
          </label>
          <input
            id="item-quantity"
            className="input"
            // Not type="number": it mishandles decimal separators across locales.
            inputMode="decimal"
            value={quantity}
            onChange={(event) => setQuantity(event.target.value.replace(',', '.'))}
          />
        </div>

        <div>
          <label className="label" htmlFor="item-unit">
            {t('item.unit')}
          </label>
          <select
            id="item-unit"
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

        <div>
          <label className="label" htmlFor="item-min">
            {t('item.minQuantity')}
          </label>
          <input
            id="item-min"
            className="input"
            inputMode="decimal"
            value={minQuantity}
            onChange={(event) => setMinQuantity(event.target.value.replace(',', '.'))}
            placeholder={t('common.optional')}
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="item-location">
            {t('item.location')}
          </label>
          <select
            id="item-location"
            className="input"
            value={locationId}
            onChange={(event) => setLocationId(event.target.value)}
          >
            <option value="">—</option>
            {flatLocations.map((location) => (
              <option key={location.id} value={location.id}>
                {' '.repeat(location.depth * 3)}
                {location.icon ?? '·'} {location.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="label" htmlFor="item-category">
            {t('item.category')}
          </label>
          <select
            id="item-category"
            className="input"
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
          >
            <option value="">—</option>
            {nestCategories(categories ?? []).flatMap((category) =>
              [category, ...category.subcategories].map(({ id, parentId, icon, name: label }) => (
                <option key={id} value={id}>
                  {parentId ? '\u00a0'.repeat(3) : ''}
                  {icon} {label}
                </option>
              )),
            )}
          </select>
        </div>
      </div>

      <div>
        <label className="label" htmlFor="item-photo">
          {t('item.photo')}
        </label>
        <div className="flex items-center gap-4">
          {photoPreview ? (
            <img src={photoPreview} alt="" className="h-20 w-20 rounded-xl object-cover" />
          ) : (
            <div aria-hidden className="flex h-20 w-20 items-center justify-center rounded-xl bg-forest-900 text-2xl">
              📷
            </div>
          )}
          <input
            id="item-photo"
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void handlePhoto(file);
            }}
            className="text-sm text-sage-200 file:mr-3 file:rounded-lg file:border-0 file:bg-forest-700 file:px-3 file:py-2 file:text-cream"
          />
        </div>
      </div>

      <div>
        <label className="label" htmlFor="item-notes">
          {t('item.notes')}
        </label>
        <textarea
          id="item-notes"
          className="input min-h-[88px]"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          placeholder="Наприклад: у білій коробці, під ножицями"
          maxLength={2000}
        />
      </div>

      {!item ? (
        <fieldset className="card space-y-4 p-4">
          <legend className="px-1 text-sm font-medium text-sage-200">
            {t('item.places')} ({t('common.optional')})
          </legend>
          <p className="text-xs text-sage-200">{t('item.placesHint')}</p>

          {places.map((place, index) => (
            <div key={place.key} className="space-y-3 rounded-xl bg-forest-900/50 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-sage-200">#{index + 1}</span>
                <button
                  type="button"
                  onClick={() => setPlaces((previous) => previous.filter((row) => row.key !== place.key))}
                  aria-label={t('item.removePlace')}
                  className="btn-quiet px-2 text-sage-200"
                >
                  ✕
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor={`shop-${place.key}`}>
                    {t('item.shop')}
                  </label>
                  <input
                    id={`shop-${place.key}`}
                    className="input"
                    value={place.shopName}
                    onChange={(event) => updatePlace(place.key, { shopName: event.target.value })}
                    placeholder="Епіцентр"
                    autoComplete="off"
                  />
                </div>
                <div>
                  <label className="label" htmlFor={`price-${place.key}`}>
                    {t('item.price')}, ₴
                  </label>
                  <input
                    id={`price-${place.key}`}
                    className="input"
                    inputMode="decimal"
                    value={place.price}
                    onChange={(event) =>
                      updatePlace(place.key, { price: event.target.value.replace(',', '.') })
                    }
                    placeholder="62.50"
                  />
                </div>
              </div>

              <div>
                <label className="label" htmlFor={`url-${place.key}`}>
                  {t('item.link')}
                </label>
                <input
                  id={`url-${place.key}`}
                  className="input"
                  value={place.url}
                  onChange={(event) => updatePlace(place.key, { url: event.target.value })}
                  placeholder="rozetka.com.ua/…"
                  inputMode="url"
                  autoCapitalize="off"
                  autoCorrect="off"
                />
              </div>

              <div>
                <label className="label" htmlFor={`note-${place.key}`}>
                  {t('item.placeNote')}
                </label>
                <input
                  id={`note-${place.key}`}
                  className="input"
                  value={place.note}
                  onChange={(event) => updatePlace(place.key, { note: event.target.value })}
                  placeholder={t('item.placeNotePlaceholder')}
                  maxLength={500}
                />
              </div>
            </div>
          ))}

          <button
            type="button"
            className="btn-ghost w-full"
            onClick={() => setPlaces((previous) => [...previous, emptyPlace()])}
          >
            + {t('item.addPlace')}
          </button>
        </fieldset>
      ) : (
        <p className="rounded-xl border border-forest-700 bg-forest-900/50 px-4 py-3 text-sm text-sage-200">
          {/* Purchases are edited on the item page so they don't clash with the version check. */}
          {t('item.places')} — на сторінці речі, під описом
        </p>
      )}

      <div className="flex gap-3 pt-2">
        <button type="submit" className="btn-primary flex-1" disabled={!isValid || saving}>
          {saving ? t('common.loading') : t('item.save')}
        </button>
        <button type="button" className="btn-ghost" onClick={() => router.back()}>
          {t('common.cancel')}
        </button>
      </div>
    </form>
  );
}

interface PlaceDraft {
  key: string;
  shopName: string;
  url: string;
  price: string;
  note: string;
}

function emptyPlace(): PlaceDraft {
  return {
    key:
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : String(Math.random()),
    shopName: '',
    url: '',
    price: '',
    note: '',
  };
}

function normalizeUrl(value: string): string {
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

function flatten(
  nodes: LocationNode[],
  depth = 0,
): Array<{ id: string; name: string; icon: string | null; depth: number }> {
  return nodes.flatMap((node) => [
    { id: node.id, name: node.name, icon: node.icon, depth },
    ...flatten(node.children, depth + 1),
  ]);
}
