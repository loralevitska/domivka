'use client';

import { useRef } from 'react';

import { useI18n } from '@/i18n/i18n-context';

export function PhotoViewer({
  photoUrl,
  thumbUrl,
  name,
}: {
  photoUrl: string;
  thumbUrl: string;
  name: string;
}) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        aria-label={`${t('photo.viewFull')}: ${name}`}
        className="shrink-0 rounded-2xl"
      >
        <img src={thumbUrl} alt="" width={128} height={128} className="h-32 w-32 rounded-2xl object-cover" />
      </button>

      {/* The dialog fills the screen, so a tap anywhere outside the photo lands on the dialog itself. */}
      <dialog
        ref={dialog}
        aria-label={name}
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
        className="h-dvh max-h-none w-full max-w-none items-center justify-center bg-forest-950/95 px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-[calc(4.5rem+env(safe-area-inset-top))] open:flex"
      >
        <button
          type="button"
          onClick={() => dialog.current?.close()}
          aria-label={t('photo.close')}
          className="btn-ghost absolute right-4 top-[calc(0.75rem+env(safe-area-inset-top))] w-11 px-0 text-lg"
        >
          <span aria-hidden>✕</span>
        </button>
        {/* Lazy, so the full-size file loads only once the dialog opens. */}
        <img src={photoUrl} alt={name} loading="lazy" className="max-h-full max-w-full object-contain" />
      </dialog>
    </>
  );
}
