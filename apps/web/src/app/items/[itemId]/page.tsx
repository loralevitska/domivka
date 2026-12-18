'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';

import { ItemForm } from '@/components/item-form';
import { PurchaseEditor } from '@/components/purchase-editor';
import { QuantityStepper } from '@/components/quantity-stepper';
import { ErrorState, LoadingState } from '@/components/states';
import { useHousehold } from '@/lib/household-context';
import { useAddToShoppingList, useDeleteItem, useItem } from '@/lib/queries';
import { useI18n } from '@/i18n/i18n-context';
import { DEFAULT_ITEM_ICON } from '@/lib/item-icon';

export default function ItemPage() {
  const { t, locale } = useI18n();
  const params = useParams<{ itemId: string }>();
  const router = useRouter();
  const { householdId } = useHousehold();

  const { data: item, isLoading, isError, refetch } = useItem(householdId, params.itemId);
  const addToList = useAddToShoppingList(householdId ?? '');
  const deleteItem = useDeleteItem(householdId ?? '');

  const [editing, setEditing] = useState(false);

  if (isLoading) return <LoadingState />;
  if (isError) return <ErrorState onRetry={() => void refetch()} />;
  if (!item || !householdId) return null;

  if (editing) {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <h1 className="text-2xl font-semibold tracking-tight">{t('item.edit')}</h1>
        {/* A new version remounts the form so its state resets to the saved item. */}
        <ItemForm
          key={item.version}
          householdId={householdId}
          item={item}
          onSaved={() => setEditing(false)}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <nav aria-label="Хлібні крихти" className="text-sm text-sage-200">
        <button type="button" onClick={() => router.back()} className="hover:text-honey-500">
          ← {t('common.back')}
        </button>
      </nav>

      <header className="flex flex-col gap-4 sm:flex-row sm:items-start">
        {item.photoUrl ? (
          <img src={item.photoUrl} alt="" className="h-32 w-32 rounded-2xl object-cover" />
        ) : (
          <div aria-hidden className="flex h-32 w-32 items-center justify-center rounded-2xl bg-forest-900 text-4xl">
            {item.category?.icon ?? DEFAULT_ITEM_ICON}
          </div>
        )}

        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">{item.name}</h1>
          {item.category ? (
            <p className="mt-1 break-words text-sm text-sage-200">
              {item.category.parent ? (
                <>
                  <Link href={`/categories/${item.category.parent.id}`} className="hover:text-honey-500">
                    {item.category.parent.name}
                  </Link>
                  <span aria-hidden> › </span>
                </>
              ) : null}
              <Link href={`/categories/${item.category.id}`} className="hover:text-honey-500">
                {item.category.name}
              </Link>
            </p>
          ) : null}
          {item.description ? <p className="mt-1 text-sage-200">{item.description}</p> : null}

          <div className="mt-3">
            <QuantityStepper
              householdId={householdId}
              itemId={item.id}
              quantity={item.quantity}
              unit={item.unit}
            />
          </div>
        </div>
      </header>

      <section className="card p-4">
        <h2 className="text-sm font-medium text-sage-200">{t('search.whereIs')}</h2>

        {item.locationPath.length > 0 ? (
          <p className="mt-2 text-lg">
            {item.locationPath.map((step, index) => (
              <span key={step.id}>
                {index > 0 ? <span aria-hidden className="text-sage-200"> / </span> : null}
                <Link href={`/rooms/${step.id}`} className="hover:text-honey-500">
                  {step.name}
                </Link>
              </span>
            ))}
          </p>
        ) : (
          <p className="mt-2 text-sage-200">{t('search.noLocation')}</p>
        )}

        {item.notes ? (
          <p className="mt-3 rounded-xl bg-forest-900/60 px-3 py-2 text-sm">{item.notes}</p>
        ) : null}
      </section>

      <PurchaseEditor
        householdId={householdId}
        itemId={item.id}
        purchases={item.purchases ?? []}
        defaultUnit={item.unit}
        locale={locale}
      />

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className="btn-ghost"
          onClick={() => addToList.mutate({ itemId: item.id, quantity: 1, unit: item.unit })}
          disabled={addToList.isPending}
        >
          🛒 {t('item.addToShopping')}
        </button>

        <button type="button" className="btn-ghost" onClick={() => setEditing(true)}>
          ✏️ {t('item.edit')}
        </button>

        <button
          type="button"
          className="btn-quiet ml-auto text-honey-400"
          onClick={() => {
            if (!window.confirm(t('item.deleteConfirm'))) return;
            deleteItem.mutate(item.id, { onSuccess: () => router.push('/') });
          }}
        >
          🗑️ {t('item.delete')}
        </button>
      </div>

      {addToList.isSuccess ? (
        <p role="status" className="text-sm text-honey-400">
          ✓ {t('shopping.add')}
        </p>
      ) : null}
    </div>
  );
}
