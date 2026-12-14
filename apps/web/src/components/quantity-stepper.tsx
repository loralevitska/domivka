'use client';

import { useState } from 'react';

import { useAdjustQuantity } from '@/lib/queries';
import { ApiError } from '@/lib/api-client';

export function QuantityStepper({
  householdId,
  itemId,
  quantity,
  unit,
  compact = false,
}: {
  householdId: string;
  itemId: string;
  quantity: number;
  unit: string;
  compact?: boolean;
}) {
  const adjust = useAdjustQuantity(householdId);

  const [pending, setPending] = useState(0);

  const [error, setError] = useState<string | null>(null);

  const displayed = Math.max(0, quantity + pending);

  function change(delta: number) {
    setError(null);

    // Functional update so rapid clicks don't read a stale value.
    setPending((previous) => previous + delta);

    adjust.mutate(
      { itemId, delta },
      {
        // Reset only once the server data has landed, or the number jumps twice.
        onSettled: () => setPending((previous) => previous - delta),

        onError: (mutationError) => {
          setError(
            mutationError instanceof ApiError
              ? mutationError.message
              : 'Не вдалося змінити кількість',
          );
        },
      },
    );
  }

  const size = compact ? 'h-9 w-9 text-base' : 'h-11 w-11 text-lg';

  return (
    <div className="inline-flex flex-col items-start gap-1">
      <div className="inline-flex items-center gap-1 rounded-xl border border-forest-700 bg-forest-900/70 p-1">
        <button
          type="button"
          onClick={() => change(-1)}
          disabled={displayed <= 0}
          aria-label={`Зменшити на 1, зараз ${displayed} ${unit}`}
          className={`${size} rounded-lg text-cream transition-colors hover:bg-forest-700 disabled:opacity-30`}
        >
          −
        </button>

        <span
          aria-live="polite"
          className={`min-w-[3.5rem] text-center tabular-nums ${compact ? 'text-sm' : 'text-base font-medium'}`}
        >
          {formatQuantity(displayed)} <span className="text-sage-200">{unit}</span>
        </span>

        <button
          type="button"
          onClick={() => change(1)}
          aria-label={`Збільшити на 1, зараз ${displayed} ${unit}`}
          className={`${size} rounded-lg text-cream transition-colors hover:bg-forest-700`}
        >
          +
        </button>
      </div>

      {error ? (
        <p role="alert" className="text-xs text-honey-400">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function formatQuantity(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(3).replace(/\.?0+$/, '');
}
