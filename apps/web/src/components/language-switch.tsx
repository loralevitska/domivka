'use client';

import { useI18n } from '@/i18n/i18n-context';
import { LOCALES, type Locale } from '@/i18n/dictionaries';

const LABELS: Record<Locale, string> = { uk: 'УКР', en: 'ENG' };

/**
 * Перемикач мови.
 *
 * ⚠️ Це група кнопок, а не декоративні дівки: role="group" + aria-pressed
 * дають скрінрідеру зрозуміти, що це перемикач і яка мова обрана зараз.
 * Візуальний колір цю інформацію не передає.
 */
export function LanguageSwitch() {
  const { locale, setLocale, t } = useI18n();

  return (
    <div role="group" aria-label={t('settings.language')} className="flex rounded-xl border border-forest-700 p-0.5">
      {LOCALES.map((code) => (
        <button
          key={code}
          type="button"
          onClick={() => setLocale(code)}
          aria-pressed={locale === code}
          className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
            locale === code ? 'bg-honey-500 text-forest-950' : 'text-sage-200 hover:bg-forest-800'
          }`}
        >
          {LABELS[code]}
        </button>
      ))}
    </div>
  );
}
