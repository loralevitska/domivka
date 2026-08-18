'use client';

import type { ReactNode } from 'react';
import { useI18n } from '@/i18n/i18n-context';

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  ЧОТИРИ СТАНИ БУДЬ-ЯКОГО ЕКРАНА З ДАНИМИ
 *
 *     loading → error → EMPTY → success
 *
 *  Третій забувають майже завжди. Користувач відкриває розділ, бачить
 *  порожнечу і не розуміє: дані ще вантажаться? зламалось? нічого немає?
 *  Хороший empty-стан завжди каже ДВІ речі: що тут має бути і що зробити зараз.
 *
 *  На співбесіді фраза «я завжди проєктую чотири стани, включно з порожнім»
 *  одразу відрізняє людину, яка робила продукт, від тієї, що робила демо.
 * ─────────────────────────────────────────────────────────────────────────────
 */

export function LoadingState({ rows = 3 }: { rows?: number }) {
  const { t } = useI18n();

  return (
    // role="status" + aria-live: скрінрідер оголосить «завантаження»,
    // інакше незряча людина просто сидить у тиші й не знає, що відбувається.
    <div role="status" aria-live="polite" className="space-y-3">
      <span className="sr-only">{t('common.loading')}</span>
      {Array.from({ length: rows }, (_, index) => (
        // key={index} тут ДОПУСТИМИЙ — рівно тому, що це статичний список
        // скелетонів: він не сортується, не фільтрується, елементи не мають
        // власного стану. У списках реальних даних так робити не можна,
        // і чому саме — велике пояснення в components/item-card.tsx.
        <div key={index} className="h-20 animate-pulse rounded-2xl bg-forest-800/60" />
      ))}
    </div>
  );
}

export function ErrorState({ onRetry, message }: { onRetry?: () => void; message?: string }) {
  const { t } = useI18n();

  return (
    <div role="alert" className="card p-6 text-center">
      <p className="text-lg font-medium">{t('common.error')}</p>
      {message ? <p className="mt-1 text-sm text-sage-200">{message}</p> : null}
      {onRetry ? (
        <button type="button" onClick={onRetry} className="btn-ghost mt-4">
          {t('common.retry')}
        </button>
      ) : null}
    </div>
  );
}

export function EmptyState({
  icon = '📦',
  title,
  text,
  action,
}: {
  icon?: string;
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <div className="card px-6 py-12 text-center">
      <div aria-hidden className="text-4xl">
        {icon}
      </div>
      <h2 className="mt-3 text-lg font-medium">{title}</h2>
      {text ? <p className="mx-auto mt-1 max-w-sm text-sm text-sage-200">{text}</p> : null}
      {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
    </div>
  );
}
