'use client';

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { dictionaries, type Locale, type TranslationKey } from './dictionaries';

interface I18nValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: TranslationKey) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  ПРОВАЙДЕР МОВИ
 *
 *  ⚠️ ГОЛОВНА ПАСТКА КОНТЕКСТУ, ЯКУ ПИТАЮТЬ НА СПІВБЕСІДАХ:
 *  будь-яка зміна значення контексту перерендерює ВСІХ споживачів. Не тільки
 *  тих, хто читає змінене поле — усіх, хто взагалі викликав useContext.
 *
 *  І найпідступніше: якщо передати у value новий обʼєкт-літерал
 *      <I18nContext.Provider value={{ locale, setLocale, t }}>
 *  то новий обʼєкт створюється НА КОЖНОМУ рендері провайдера, і всі
 *  споживачі перерендеряться навіть тоді, коли мова не змінювалась.
 *
 *  Тому value загорнуте в useMemo, а t — у useCallback.
 *  Ось це і є той рідкісний випадок, коли мемоізація потрібна ОБʼЄКТИВНО,
 *  а не «про всяк випадок»: вона тут не оптимізація, а частина коректності
 *  роботи контексту.
 *
 *  Коли контекст «дорогий» по-справжньому — його ділять на два:
 *  окремо дані, окремо функції-екшени. Тоді компоненти, яким потрібні лише
 *  екшени, не перерендеряться при зміні даних.
 * ─────────────────────────────────────────────────────────────────────────────
 */
export function I18nProvider({
  initialLocale,
  children,
}: {
  initialLocale: Locale;
  children: ReactNode;
}) {
  // Початкове значення приходить із СЕРВЕРА (з куки, див. app/layout.tsx).
  // Якби ми читали localStorage у useEffect, перший кадр був би завжди
  // українською, а потім блимав би на англійську — класичний «спалах
  // неправильного контенту» (FOUC).
  const [locale, setLocaleState] = useState<Locale>(initialLocale);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    // Кука, а не localStorage — щоб сервер міг прочитати мову ще до рендеру
    // і віддати правильний lang у <html>. localStorage на сервері не існує.
    document.cookie = `locale=${next}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
    document.documentElement.lang = next;
  }, []);

  const t = useCallback((key: TranslationKey) => dictionaries[locale][key], [locale]);

  const value = useMemo<I18nValue>(() => ({ locale, setLocale, t }), [locale, setLocale, t]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const context = useContext(I18nContext);

  // Кидати помилку, а не повертати дефолт — навмисно.
  // Мовчазний фолбек ховає реальний баг: компонент опинився поза провайдером,
  // і це виявиться в проді порожніми написами. Хай падає одразу й голосно.
  if (!context) {
    throw new Error('useI18n має викликатись усередині <I18nProvider>');
  }

  return context;
}
