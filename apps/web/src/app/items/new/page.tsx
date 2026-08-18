'use client';

import { ItemForm } from '@/components/item-form';
import { LoadingState } from '@/components/states';
import { useHousehold } from '@/lib/household-context';
import { useI18n } from '@/i18n/i18n-context';

export default function NewItemPage() {
  const { t } = useI18n();
  const { householdId } = useHousehold();

  if (!householdId) return <LoadingState rows={2} />;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">{t('item.new')}</h1>
      <ItemForm householdId={householdId} />
    </div>
  );
}
