'use client';

import { useHousehold } from '@/lib/household-context';

/**
 * Перемикач домівок: «Наша квартира» ↔ «Дім батьків».
 *
 * ⚠️ ЧОМУ ТУТ НАВМИСНО ЗВИЧАЙНИЙ <select>, А НЕ КРАСИВИЙ ДРОПДАУН.
 * Нативний select на телефоні відкриває системний список — великий,
 * зі звичною поведінкою, з підтримкою скрінрідера й клавіатури з коробки.
 * Самописний дропдаун довелося б забезпечувати роллю listbox, керуванням
 * фокусом, Escape, стрілками й читанням для скрінрідера — і все одно
 * вийшло б гірше. Це рівно той випадок, коли «некрасиво, але правильно».
 *
 * Це також CONTROLLED-компонент: значення приходить із React-стану, зміна
 * йде через onChange. Альтернатива (uncontrolled, через defaultValue + ref)
 * доречна у великих формах, де не треба реагувати на кожне натискання.
 */
export function HouseholdSwitch() {
  const { households, householdId, setHouseholdId } = useHousehold();

  // Одна домівка — перемикати нічого. Прибираємо зайвий елемент з інтерфейсу
  // замість того, щоб показувати неактивний select.
  if (households.length <= 1) return null;

  return (
    <select
      value={householdId ?? ''}
      onChange={(event) => setHouseholdId(event.target.value)}
      aria-label="Домівка"
      className="max-w-[9.5rem] truncate rounded-xl border border-forest-700 bg-forest-900 px-3 py-2 text-sm text-cream"
    >
      {households.map((household) => (
        <option key={household.id} value={household.id}>
          {household.name}
        </option>
      ))}
    </select>
  );
}
