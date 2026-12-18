'use client';

import Link from 'next/link';

import { QuantityStepper } from './quantity-stepper';
import { useI18n } from '@/i18n/i18n-context';
import type { ItemSummary } from '@/lib/types';
import { DEFAULT_ITEM_ICON } from '@/lib/item-icon';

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
        <li key={item.id} className="min-w-0">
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
        {/* Empty alt: the name is shown right next to the photo. Plain <img> because photo
            sizes are unknown and next/image would need remote domain config. */}
        {item.photoUrl ? (
          <img
            src={item.photoThumbUrl ?? item.photoUrl}
            alt=""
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
            {item.category?.icon ?? DEFAULT_ITEM_ICON}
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
            <span className="chip mt-1.5 max-w-full">
              <span aria-hidden>{item.category.icon}</span>
              <span className="truncate">
                {item.category.parent ? `${item.category.parent.name} › ` : null}
                {item.category.name}
              </span>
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
          <span className="chip border-honey-600/60 text-honey-400">
            {item.quantity === 0 ? t('item.empty') : t('item.low')}
          </span>
        ) : null}
      </div>
    </article>
  );
}
