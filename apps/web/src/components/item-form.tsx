'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { api, ApiError } from '@/lib/api-client';
import { useCategories, useLocationTree } from '@/lib/queries';
import { useI18n } from '@/i18n/i18n-context';
import type { ItemDetail, LocationNode } from '@/lib/types';

interface Props {
  householdId: string;
  /** Є → режим редагування, немає → створення. */
  item?: ItemDetail;
}

/**
 * ═════════════════════════════════════════════════════════════════════════════
 *  ФОРМА РЕЧІ
 *
 *  ── CONTROLLED vs UNCONTROLLED ────────────────────────────────────────────
 *  Тут controlled: значення живе в React-стані, зміна йде через onChange.
 *  Плюси: можна валідувати на льоту, вмикати/вимикати кнопку, форматувати ввід.
 *  Мінус: рендер на кожну натиснуту літеру (для форми на 8 полів — дрібниця).
 *
 *  Uncontrolled (defaultValue + ref або FormData) виграє, коли полів багато
 *  і проміжні значення нікому не потрібні. Правильна відповідь на співбесіді
 *  не «controlled кращий», а «залежить від того, чи потрібно реагувати на
 *  кожне натискання».
 *
 *  ── ЩО ТУТ ВАЖЛИВІШЕ ЗА ВСЕ: ОПТИМІСТИЧНИЙ ЛОК ───────────────────────────
 *  При редагуванні ми відправляємо `version` — версію, яку бачили, коли
 *  відкрили форму. Якщо за цей час хтось зберіг зміни, сервер поверне 409,
 *  і ми чесно скажемо «дані змінились», замість того щоб мовчки затерти
 *  чужу роботу. Це той самий lost update, тільки на рівні всієї форми.
 *  Реалізація сервера: apps/api/src/items/items.service.ts → update().
 * ═════════════════════════════════════════════════════════════════════════════
 */
export function ItemForm({ householdId, item }: Props) {
  const { t } = useI18n();
  const router = useRouter();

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

  // Беремо готовий ключ із API, а не парсимо його з URL.
  // Раніше тут було item.photoUrl.replace('/uploads/', '') — і це зламалось би
  // тієї ж миті, коли фото переїхали в R2 і URL став абсолютним.
  // Правило: якщо значення потрібне клієнту — хай сервер віддає його явно,
  // а не зашиває всередину іншого рядка.
  const [photoPath, setPhotoPath] = useState<string | null>(item?.photoPath ?? null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(item?.photoUrl ?? null);

  /**
   * МІСЦЯ ПОКУПКИ — динамічний список, а не три окремі поля.
   *
   * Одну річ купують у різних місцях: у першому розкупили, у другому
   * дорожче, у третьому доставка тиждень. Тому це масив, і його можна
   * розширювати кнопкою «+».
   *
   * ⚠️ У кожного рядка є власний `key` — випадковий, згенерований при
   * створенні, а НЕ індекс масиву. Причина та сама, що й у списках даних:
   * коли рядок видаляють із середини, індекси зсуваються, і React
   * перевикористовує не той інпут — текст «переїжджає» в сусідній рядок.
   * Тут це видно одразу, бо в кожному рядку живий стан форми.
   */
  const [places, setPlaces] = useState<PlaceDraft[]>([]);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /*
   * ⚠️ ПОХІДНЕ ЗНАЧЕННЯ РАХУЄТЬСЯ ПІД ЧАС РЕНДЕРУ, А НЕ В useEffect.
   *
   * Так робити НЕ треба:
   *     const [isValid, setIsValid] = useState(false);
   *     useEffect(() => { setIsValid(name.trim().length > 0); }, [name]);
   *
   * Це зайвий стан + зайвий рендер + гарантований момент, коли isValid
   * ще не встиг оновитись. Правило: якщо значення однозначно виводиться
   * з інших — це НЕ стан. Рахуй прямо тут.
   *
   * 💡 «useEffect для синхронізації стану зі станом» — найчастіша помилка,
   * яку шукають на співбесідах у React-розробників.
   */
  const isValid = name.trim().length > 0 && Number(quantity) >= 0;

  /**
   * Оновлення одного рядка списку.
   *
   * ⚠️ Функціональний оновлювач `previous => …`, а не `setPlaces([...places])`.
   * Причина та сама, що й у quantity-stepper.tsx: `places` у замиканні —
   * це знімок на момент рендеру. Два швидкі оновлення підряд (наприклад,
   * автозаповнення браузера) затерли б одне одного.
   *
   * І `map` замість мутації елемента: React порівнює посилання, тому
   * `places[i].shopName = x` не викличе рендер узагалі.
   */
  function updatePlace(key: string, patch: Partial<Omit<PlaceDraft, 'key'>>): void {
    setPlaces((previous) => previous.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  // Плаский список локацій для <select>. Теж похідне значення — рахуємо тут.
  const flatLocations = flatten(tree ?? []);

  async function handlePhoto(file: File): Promise<void> {
    setError(null);

    // Перевірка на клієнті — це ЗРУЧНІСТЬ (миттєвий відгук, не чекаємо мережі).
    // Захист — на сервері: uploads.controller.ts. Клієнтську перевірку
    // обходить будь-хто через консоль, тому вона ніколи не буває єдиною.
    if (!file.type.startsWith('image/')) {
      setError('Оберіть, будь ласка, зображення');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError('Файл завеликий — до 8 МБ');
      return;
    }

    // Локальний прев'ю ще ДО завантаження: людина одразу бачить, що обрала.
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
    // Без preventDefault браузер перезавантажить сторінку — і весь стан зникне.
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
        await api.patch(`/households/${householdId}/items/${item.id}`, {
          ...payload,
          // ← ось воно, ядро оптимістичного локу
          version: item.version,
        });
        router.push(`/items/${item.id}`);
      } else {
        // Порожні рядки просто відкидаємо: людина могла натиснути «+»
        // і передумати. Змушувати її видаляти зайвий блок — зайвий крок.
        const purchases = places
          .filter((place) => place.shopName.trim() || place.url.trim() || place.price)
          .map((place) => ({
            shopName: place.shopName.trim() || undefined,
            // Дописуємо https:// самі — Zod на бекенді вимагає повний URL,
            // а друкувати протокол руками ніхто не буде.
            url: place.url.trim() ? normalizeUrl(place.url.trim()) : undefined,
            price: place.price === '' ? undefined : Number(place.price),
            currency: 'UAH',
            amount: Number(quantity),
            unit,
            note: place.note.trim() || undefined,
          }));

        // Річ і її перша покупка створюються ОДНІЄЮ транзакцією на сервері.
        const created = await api.post<ItemDetail>(`/households/${householdId}/items`, {
          ...payload,
          purchases,
        });
        router.push(`/items/${created.id}`);
      }

      // ⚠️ refresh потрібен, щоб серверні дані в кешах Next оновились.
      // Без нього список речей може ще деякий час показувати старі дані.
      router.refresh();
    } catch (submitError) {
      if (submitError instanceof ApiError) {
        // Кожен код помилки — свій текст. «Щось пішло не так» не допомагає
        // нікому, а 409 при збереженні означає цілком конкретну річ.
        setError(
          submitError.isConflict
            ? submitError.message
            : (submitError.details?.[0]?.message ?? submitError.message),
        );
      } else {
        setError('Не вдалося зберегти');
      }
    } finally {
      // finally — щоб кнопка розблокувалась і при помилці теж.
      // Забути це = «кнопка назавжди сіра», класика.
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
        {/* htmlFor + id — це не формальність: без звʼязку кліком по підпису
            не сфокусуєшся на полі, а скрінрідер прочитає «текстове поле»
            без жодної назви. */}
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
            // inputMode="decimal" — на телефоні відкриється цифрова клавіатура.
            // type="number" тут гірший: він дає стрілочки, ламає кому/крапку
            // в різних локалях і скроляє значення колесом миші.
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
                {/* Відступ нерозривними пробілами показує вкладеність:
                    «Кухня / Тумбочка / Біла коробка». Дешево й зрозуміло. */}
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
            {(categories ?? []).map((category) => (
              <option key={category.id} value={category.id}>
                {category.icon} {category.name}
              </option>
            ))}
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
            // capture="environment" на телефоні одразу пропонує зняти
            // основною камерою — швидше, ніж шукати фото в галереї.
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
          {/* fieldset + legend — правильний спосіб згрупувати повʼязані поля.
              Скрінрідер прочитає legend перед кожним полем групи. */}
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
          {/* Під час редагування місця покупки керуються окремо — на картці
              речі. Так додавання магазину не конфліктує з перевіркою версії
              (оптимістичний лок) і не вимагає зберігати всю форму. */}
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
  /** Стабільний ключ рядка. Саме ключ, а не індекс — див. коментар до places. */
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

/** 'rozetka.com.ua/x' → 'https://rozetka.com.ua/x' */
function normalizeUrl(value: string): string {
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

/** Дерево → плаский список із глибиною, для <select>. */
function flatten(
  nodes: LocationNode[],
  depth = 0,
): Array<{ id: string; name: string; icon: string | null; depth: number }> {
  return nodes.flatMap((node) => [
    { id: node.id, name: node.name, icon: node.icon, depth },
    ...flatten(node.children, depth + 1),
  ]);
}
