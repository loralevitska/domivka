'use client';

import { useId, useRef, type MouseEvent } from 'react';

import { useI18n } from '@/i18n/i18n-context';
import { EMOJI_SECTIONS } from '@/lib/emoji';

export function EmojiPicker({
  value,
  defaultEmoji,
  onChange,
}: {
  /** An empty string means no icon. */
  value: string;
  defaultEmoji: string;
  onChange: (icon: string) => void;
}) {
  const { t } = useI18n();
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);

  const shown = value || defaultEmoji;

  function close(): void {
    dialogRef.current?.close();
  }

  function choose(icon: string): void {
    onChange(icon);
    close();
  }

  // The content covers the whole dialog, so only backdrop clicks target the dialog itself.
  function handleDialogClick(event: MouseEvent<HTMLDialogElement>): void {
    if (event.target === event.currentTarget) close();
  }

  return (
    <>
      <button
        type="button"
        onClick={() => dialogRef.current?.showModal()}
        aria-haspopup="dialog"
        aria-label={`${t('categories.icon')}: ${shown}`}
        className="btn-ghost w-20 shrink-0 text-2xl"
      >
        {shown}
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onClick={handleDialogClick}
        className="m-0 mt-auto max-h-[85dvh] w-full max-w-none flex-col overflow-hidden rounded-t-2xl bg-forest-900 text-cream shadow-card backdrop:bg-black/60 open:flex sm:m-auto sm:max-h-[70dvh] sm:max-w-md sm:rounded-2xl"
      >
        <div className="flex items-center gap-1 border-b border-forest-700 py-2 pl-4 pr-2">
          <h2 id={titleId} className="flex-1 text-lg font-medium">
            {t('emoji.title')}
          </h2>
          <button type="button" onClick={() => choose('')} className="btn-quiet">
            {t('emoji.clear')}
          </button>
          <button
            type="button"
            onClick={close}
            aria-label={t('common.close')}
            className="btn-quiet w-11 px-0"
          >
            <span aria-hidden>✕</span>
          </button>
        </div>

        <div
          className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 pt-3"
          style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))' }}
        >
          {EMOJI_SECTIONS.map((section) => (
            <section key={section.labelKey}>
              <h3 className="label">{t(section.labelKey)}</h3>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1">
                {section.emojis.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => choose(emoji)}
                    aria-pressed={emoji === value}
                    className={`flex h-11 items-center justify-center rounded-xl text-2xl ${
                      emoji === value
                        ? 'bg-forest-700 ring-2 ring-inset ring-honey-500'
                        : 'hover:bg-forest-800'
                    }`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      </dialog>
    </>
  );
}
