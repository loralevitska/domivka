'use client';

import Link from 'next/link';

import { QuantityStepper } from './quantity-stepper';
import { useI18n } from '@/i18n/i18n-context';
import type { ItemSummary } from '@/lib/types';

/**
 * ═════════════════════════════════════════════════════════════════════════════
 *  ⭐ НАВЧАЛЬНИЙ БЛОК №3: КЛЮЧІ В СПИСКАХ
 *
 *  ── ЩО ВЗАГАЛІ РОБИТЬ key ─────────────────────────────────────────────────
 *  React не «порівнює DOM». Він порівнює два дерева елементів і вирішує,
 *  який компонент якому відповідає. Усередині одного списку відповідність
 *  визначає САМЕ key. Це не оптимізація й не порада — це вхідні дані
 *  алгоритму узгодження (reconciliation).
 *
 *  ── ЧОМУ key={index} — ЦЕ БАГ, А НЕ СТИЛЬ ─────────────────────────────────
 *  Список: [Скотч, Ножиці, Ізолента], ключі 0, 1, 2.
 *  Видаляємо «Скотч». Тепер: [Ножиці, Ізолента] з ключами 0, 1.
 *
 *  З точки зору React під ключем 0 БУВ «Скотч» і ЛИШИВСЯ компонент під
 *  ключем 0 — просто з іншими пропсами. Тому він НЕ перемонтує компонент,
 *  а перевикористає існуючий. Наслідки:
 *    • стан лишається чужому рядку: текст, набраний в інпуті «Скотча»,
 *      опиняється в рядку «Ножиці»;
 *    • незавершена анімація/фокус переїжджають не туди;
 *    • оптимістичне оновлення в QuantityStepper показує кількість від
 *      попереднього елемента.
 *
 *  ⚠️ Найпідступніше: у списку без стану це НЕ ПОМІТНО. Баг спить, поки
 *  хтось не додасть у рядок інпут або локальний стан — і тоді ламається
 *  «на рівному місці» через півроку.
 *
 *  ── КОЛИ key={index} ДОПУСТИМИЙ ───────────────────────────────────────────
 *  Якщо список одночасно: статичний (не сортується, не фільтрується,
 *  нічого не вставляється в середину) і без власного стану в рядках.
 *  Приклад — скелетони завантаження в components/states.tsx.
 *
 *  ── ЯК ПЕРЕВІРИТИ САМІЙ ───────────────────────────────────────────────────
 *  Заміни нижче key={item.id} на key={index}, зміни кількість у першої речі
 *  й видали її. Побачиш, як «зависла» цифра переїде на сусідній рядок.
 * ═════════════════════════════════════════════════════════════════════════════
 */
export function ItemGrid({
  items,
  householdId,
  showLocation = true,
}: {
  items: ItemSummary[];
  householdId: string;
  showLocation?: boolean;
}) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((item) => (
        // ✅ key = стабільний ідентифікатор із бази.
        // ❌ key={index} — див. великий коментар вище.
        <li key={item.id}>
          <ItemCard item={item} householdId={householdId} showLocation={showLocation} />
        </li>
      ))}
    </ul>
  );
}

export function ItemCard({
  item,
  householdId,
  showLocation = true,
}: {
  item: ItemSummary;
  householdId: string;
  showLocation?: boolean;
}) {
  const { t } = useI18n();

  return (
    <article className="card flex h-full flex-col gap-3 p-3">
      <div className="flex gap-3">
        {/*
          Зображення.
          ⚠️ alt="" (порожній, не відсутній!) — правильно для декоративних
          картинок: скрінрідер їх пропускає. Якби ми написали alt={item.name},
          назва прочиталась би двічі — з картинки й із заголовка поруч.
          Порожній alt — це усвідомлене «тут немає нової інформації».

          Тут звичайний <img>, а не next/image, навмисно: фото роздає наш
          бекенд з /uploads, розміри заздалегідь невідомі, а оптимізатор Next
          вимагав би налаштування домену й додав би вузьке місце. Компроміс
          свідомий — у docs/ROADMAP.md описано, коли варто перейти.
        */}
        {item.photoUrl ? (
          <img
            // Мініатюра, а не повне фото. На екрані воно 64×64 — тягнути сюди
            // 200 КБ замість 15 КБ означає в 13 разів більше трафіку на
            // кожну картку. На списку з 30 речей це різниця між «миттєво»
            // і «чекаю пів хвилини в магазині».
            src={item.photoThumbUrl ?? item.photoUrl}
            alt=""
            // loading="lazy" — браузер не вантажить те, що поза екраном.
            // decoding="async" — декодування не блокує головний потік,
            // тому список не «сіпається» під час скролу.
            loading="lazy"
            decoding="async"
            width={64}
            height={64}
            className="h-16 w-16 shrink-0 rounded-xl object-cover"
          />
        ) : (
          <div
            aria-hidden
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-forest-900 text-2xl"
          >
            {item.category?.icon ?? '📦'}
          </div>
        )}

        <div className="min-w-0 flex-1">
          <h3 className="truncate font-medium">
            <Link href={`/items/${item.id}`} className="hover:text-honey-500">
              {item.name}
            </Link>
          </h3>

          {showLocation && item.location ? (
            <p className="mt-0.5 truncate text-sm text-sage-200">
              <span aria-hidden>{item.location.icon ?? '📍'} </span>
              {item.location.name}
            </p>
          ) : null}

          {item.category ? (
            <span className="chip mt-1.5">
              <span aria-hidden>{item.category.icon}</span>
              {item.category.name}
            </span>
          ) : null}
        </div>
      </div>

      <div className="mt-auto flex items-center justify-between gap-2">
        <QuantityStepper
          householdId={householdId}
          itemId={item.id}
          quantity={item.quantity}
          unit={item.unit}
          compact
        />

        {item.isLow ? (
          // Колір НЕ єдиний носій сенсу: поруч завжди є текст.
          // Близько 8% чоловіків не розрізняють червоний і зелений —
          // «підсвітити червоним» для них не означає нічого.
          <span className="chip border-honey-600/60 text-honey-400">
            {item.quantity === 0 ? t('item.empty') : t('item.low')}
          </span>
        ) : null}
      </div>
    </article>
  );
}
