'use client';

import { useState } from 'react';

import { useAdjustQuantity } from '@/lib/queries';
import { ApiError } from '@/lib/api-client';

/**
 * ═════════════════════════════════════════════════════════════════════════════
 *  ⭐ НАВЧАЛЬНИЙ КОМПОНЕНТ №1: ЩО НАСПРАВДІ РОБИТЬ setState
 *
 *  Тут навмисно зібрано все, що питають про стан у React.
 *
 *  ── 1. СТАН НЕ ЗМІНЮЄТЬСЯ МИТТЄВО ────────────────────────────────────────
 *
 *      const [count, setCount] = useState(0);
 *      function onClick() {
 *        setCount(count + 1);
 *        console.log(count);   // ← НУЛЬ. Не 1.
 *      }
 *
 *  Чому: `count` — це звичайна константа, захоплена замиканням цього
 *  конкретного рендеру. setCount не змінює її, а ПЛАНУЄ новий рендер,
 *  у якому useState поверне нове значення. Поки рендер не відбувся,
 *  count у цій функції назавжди дорівнює тому, чим був.
 *
 *  ── 2. ОНОВЛЕННЯ ПАКЕТУЮТЬСЯ (batching) ──────────────────────────────────
 *
 *      setCount(count + 1);
 *      setCount(count + 1);
 *      // count було 0 → стане 1, а не 2
 *
 *  Обидва виклики порахували 0 + 1. React зібрав їх у один рендер.
 *  Впізнаєш? Це та сама механіка, що й LOST UPDATE у базі: двоє прочитали
 *  однакове значення, обидва записали, одне загубилось.
 *
 *  ── 3. ФУНКЦІОНАЛЬНИЙ ОНОВЛЮВАЧ — це «атомарний UPDATE» для React ─────────
 *
 *      setCount(prev => prev + 1);
 *      setCount(prev => prev + 1);
 *      // → 2. Завжди.
 *
 *  React застосовує функції по черзі до АКТУАЛЬНОГО значення, а не до
 *  захопленого в замиканні. Рівно те саме, що `SET quantity = quantity + 1`
 *  замість `SET quantity = 9`: обчислення відбувається там, де живе правда.
 *
 *  💡 Ця паралель — готова відповідь для співбесіди. Мало хто помічає, що
 *     lost update на бекенді і stale closure на фронті — це один і той самий
 *     клас помилки: read-modify-write без атомарності.
 *
 *  ── ЯК ПЕРЕВІРИТИ ВЛАСНОРУЧ (5 хвилин) ───────────────────────────────────
 *   1. Заміни рядок з `previous => previous + delta` на `pending + delta`.
 *   2. Швидко натисни «+» пʼять разів поспіль.
 *   3. Порахуй, скільки одиниць реально додалось — буде менше пʼяти.
 *   4. Поверни функціональний варіант, повтори — тепер рівно пʼять.
 *
 *  ── 4. STRICT MODE І ПОДВІЙНИЙ ВИКЛИК ────────────────────────────────────
 *  У режимі розробки React рендерить компонент двічі й двічі викликає ефекти.
 *  Це навмисно: так виявляються нечисті рендери й забутий cleanup.
 *  Якщо компонент ламається у StrictMode — він зламаний і в проді,
 *  просто там це проявиться рідше й у гіршому місці.
 * ═════════════════════════════════════════════════════════════════════════════
 */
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

  // Локальний лічильник «скільки змін ще в польоті».
  // Потрібен, щоб цифра на екрані реагувала миттєво, навіть якщо мережа
  // повільна: людина тисне «−» і бачить результат зараз, а не за секунду.
  const [pending, setPending] = useState(0);

  const [error, setError] = useState<string | null>(null);

  const displayed = Math.max(0, quantity + pending);

  function change(delta: number) {
    setError(null);

    // ✅ ФУНКЦІОНАЛЬНИЙ ОНОВЛЮВАЧ.
    // Саме він робить швидкі натискання коректними: React застосує кожну
    // функцію до актуального значення, а не до захопленого замиканням.
    //
    // ❌ Так робити НЕ можна (лишено для порівняння в коментарі):
    //    setPending(pending + delta);
    //    П'ять швидких кліків → зарахується один-два.
    setPending((previous) => previous + delta);

    adjust.mutate(
      { itemId, delta },
      {
        // onSettled спрацьовує і на успіх, і на помилку.
        // Скидаємо локальну «дельту в польоті» тільки тут — інакше цифра
        // стрибне двічі: спочатку від нашого pending, потім від оновлених
        // серверних даних.
        onSettled: () => setPending((previous) => previous - delta),

        onError: (mutationError) => {
          // 409 «стільки немає» — це нормальна ситуація, а не збій.
          // Показуємо зрозумілий текст замість «Error 409».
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
          // aria-label обовʼязковий: символ «−» скрінрідер прочитає як
          // «дефіс» або промовчить. Кнопка без назви — кнопка без сенсу.
          aria-label={`Зменшити на 1, зараз ${displayed} ${unit}`}
          className={`${size} rounded-lg text-cream transition-colors hover:bg-forest-700 disabled:opacity-30`}
        >
          −
        </button>

        {/* aria-live="polite": скрінрідер оголосить нове значення після
            зміни, не перебиваючи користувача на півслові. */}
        <span
          aria-live="polite"
          className={`min-w-[3.5rem] text-center tabular-nums ${compact ? 'text-sm' : 'text-base font-medium'}`}
        >
          {/* tabular-nums — моноширинні цифри. Без цього ширина стрибає
              при переході 9 → 10, і кнопки «пливуть» під пальцем. */}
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

/**
 * 1.5 → «1.5», 2.000 → «2».
 *
 * Нагадування, звідки взявся дріб: на бекенді кількість зберігається як
 * numeric(12,3), бо double дає 0.1 + 0.2 = 0.30000000000000004.
 * Prisma віддає Decimal, мапер перетворює його на number — див.
 * apps/api/src/items/item.mapper.ts.
 */
function formatQuantity(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(3).replace(/\.?0+$/, '');
}
