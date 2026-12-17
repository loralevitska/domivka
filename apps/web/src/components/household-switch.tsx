'use client';

import { useHousehold } from '@/lib/household-context';

export function HouseholdSwitch() {
  const { households, householdId, setHouseholdId } = useHousehold();

  if (households.length <= 1) return null;

  return (
    <select
      value={householdId ?? ''}
      onChange={(event) => setHouseholdId(event.target.value)}
      aria-label="Домівка"
      className="min-w-0 max-w-[9.5rem] truncate rounded-xl border border-forest-700 bg-forest-900 px-3 py-2 text-sm text-cream"
    >
      {households.map((household) => (
        <option key={household.id} value={household.id}>
          {household.name}
        </option>
      ))}
    </select>
  );
}
