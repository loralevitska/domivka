'use client';

import { useEffect, useState } from 'react';

/**
 * ═════════════════════════════════════════════════════════════════════════════
 *  ⭐ НАВЧАЛЬНИЙ КОМПОНЕНТ №2: RACE CONDITION НА ФРОНТЕНДІ
 *
 *  ── ЯК ЦЕ ЛАМАЄТЬСЯ ──────────────────────────────────────────────────────
 *
 *  Користувач швидко друкує «скотч». Летять запити:
 *      "ск"    → сервер відповідає за 800 мс (велика вибірка)
 *      "скот"  → за 120 мс
 *      "скотч" → за 100 мс
 *
 *  Порядок ВІДПОВІДЕЙ: «скотч», «скот», «ск».
 *  Наївний код `setResults(await fetch(...))` покаже результати для «ск» —
 *  бо вони прийшли останніми й затерли правильні.
 *
 *  💡 Це та сама механіка, що й lost update у базі: два асинхронні процеси
 *     пишуть в одне місце, виграє той, хто фінішував пізніше, а не той,
 *     хто актуальний. Проговорити цю паралель на співбесіді — сильний хід:
 *     показує, що ти бачиш не два різні трюки, а один клас проблем.
 *
 *  ── ТРИ СПОСОБИ ВИПРАВИТИ ────────────────────────────────────────────────
 *
 *  1. ignore-прапорець у cleanup — найпростіший, працює завжди:
 *
 *       useEffect(() => {
 *         let ignore = false;
 *         fetch(url).then(r => r.json()).then(data => {
 *           if (!ignore) setResults(data);   // ← застаріла відповідь мовчки відкидається
 *         });
 *         return () => { ignore = true; };   // ← cleanup при зміні query
 *       }, [query]);
 *
 *  2. AbortController — краще: запит РЕАЛЬНО обривається, сервер не витрачає
 *     ресурси на відповідь, яка нікому не потрібна:
 *
 *       useEffect(() => {
 *         const controller = new AbortController();
 *         fetch(url, { signal: controller.signal })…
 *         return () => controller.abort();
 *       }, [query]);
 *
 *  3. React Query — робить обидва пункти сам. Ключ кешу містить query,
 *     тому відповідь на старий ключ фізично не може потрапити в новий,
 *     а signal прокидається у fetch автоматично.
 *     Саме цей варіант використано в застосунку — див. lib/queries.ts → useSearch.
 *
 *  ── ЩО РОБИТЬ ЦЕЙ КОМПОНЕНТ ──────────────────────────────────────────────
 *  Він відповідає лише за поле вводу й debounce. Сам запит робить сторінка
 *  через useSearch. Розділення навмисне: компонент вводу нічого не знає
 *  про мережу, і його легко тестувати.
 * ═════════════════════════════════════════════════════════════════════════════
 */
export function SearchBox({
  value,
  onDebouncedChange,
  placeholder,
  autoFocus = false,
}: {
  value: string;
  onDebouncedChange: (value: string) => void;
  placeholder: string;
  autoFocus?: boolean;
}) {
  // Контрольований інпут: те, що бачить користувач, оновлюється МИТТЄВО.
  // Затримка стосується лише запиту, а не набору тексту — інакше поле
  // «залипає» і здається зламаним.
  const [draft, setDraft] = useState(value);

  /**
   * DEBOUNCE.
   *
   * ⚠️ КЛЮЧОВИЙ РЯДОК ТУТ — `return () => clearTimeout(timer)`.
   *
   * Без нього кожне натискання створює новий таймер, і жоден не скасовується:
   * надрукувала 5 літер — полетить 5 запитів, останній із яких може прийти
   * не останнім (див. гонку вище). Cleanup скасовує попередній таймер,
   * тому запит іде один — після паузи в наборі.
   *
   * ⚠️ І ЩЕ: у StrictMode (режим розробки) React навмисно виконує ефект,
   * одразу викликає cleanup і виконує знову. Якщо забути cleanup, у
   * розробці зʼявиться подвійний запит — і це не баг React, це його спосіб
   * показати тобі, що cleanup відсутній.
   *
   * Це ЛЕГІТИМНИЙ useEffect: синхронізація із зовнішньою системою (таймером).
   * Порівняй з нелегітимними — список у lib/household-context.tsx.
   */
  useEffect(() => {
    const timer = setTimeout(() => onDebouncedChange(draft), 300);
    return () => clearTimeout(timer);
  }, [draft, onDebouncedChange]);

  return (
    <div className="relative">
      <span aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-lg">
        🔎
      </span>

      <input
        type="search"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        // autoFocus зручний на сторінці пошуку, але шкідливий будь-де ще:
        // на мобільному він одразу викидає клавіатуру й перекриває пів екрана.
        autoFocus={autoFocus}
        // inputMode="search" підказує мобільній клавіатурі показати
        // кнопку «Пошук» замість «Enter». Дрібниця, яку помічають усі.
        inputMode="search"
        // Українські назви не треба автовиправляти в англійські слова.
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        className="input pl-12 text-base"
      />

      {draft ? (
        <button
          type="button"
          onClick={() => setDraft('')}
          aria-label="Очистити пошук"
          className="absolute right-3 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-sage-200 hover:bg-forest-700"
        >
          ✕
        </button>
      ) : null}
    </div>
  );
}
