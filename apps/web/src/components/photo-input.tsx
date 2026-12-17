'use client';

import { useId, useRef, useState } from 'react';

import { api, ApiError } from '@/lib/api-client';
import { useI18n } from '@/i18n/i18n-context';

export interface PhotoValue {
  photoPath: string | null;
  photoUrl: string | null;
}

export function PhotoInput({
  value,
  onChange,
  onError,
  onUploadingChange,
  removable = false,
}: {
  value: PhotoValue;
  onChange: (value: PhotoValue) => void;
  /** Called with null when a new attempt starts. */
  onError: (message: string | null) => void;
  onUploadingChange?: (uploading: boolean) => void;
  removable?: boolean;
}) {
  const { t } = useI18n();
  const labelId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const chooseButton = useRef<HTMLButtonElement>(null);

  const [uploadPreview, setUploadPreview] = useState<string | null>(null);

  const uploading = uploadPreview !== null;
  const preview = uploadPreview ?? value.photoUrl;

  async function handleFile(file: File): Promise<void> {
    onError(null);

    if (!file.type.startsWith('image/')) {
      onError(t('photo.notImage'));
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      onError(t('photo.tooLarge'));
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    setUploadPreview(objectUrl);
    onUploadingChange?.(true);

    try {
      const uploaded = await api.upload(file);
      onChange({ photoPath: uploaded.photoPath, photoUrl: uploaded.url });
    } catch (uploadError) {
      // UPLOAD_FAILED means the response had no server text.
      onError(
        uploadError instanceof ApiError && uploadError.code !== 'UPLOAD_FAILED'
          ? uploadError.message
          : t('photo.uploadFailed'),
      );
    } finally {
      setUploadPreview(null);
      onUploadingChange?.(false);
      URL.revokeObjectURL(objectUrl);
    }
  }

  return (
    <div role="group" aria-labelledby={labelId}>
      <span id={labelId} className="label">
        {t('item.photo')}
      </span>
      <div className="flex items-center gap-4">
        {preview ? (
          <img src={preview} alt="" className="h-20 w-20 shrink-0 rounded-xl object-cover" />
        ) : (
          <div
            aria-hidden
            className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-forest-900 text-2xl"
          >
            📷
          </div>
        )}

        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            // Without the reset, picking the same file again fires no change event.
            event.target.value = '';
            if (file) void handleFile(file);
          }}
        />

        <div className="flex min-w-0 flex-wrap gap-2">
          <button
            ref={chooseButton}
            type="button"
            className="btn-ghost"
            disabled={uploading}
            onClick={() => fileInput.current?.click()}
          >
            {uploading ? t('photo.uploading') : value.photoPath ? t('photo.replace') : t('photo.choose')}
          </button>
          {removable && value.photoPath && !uploading ? (
            <button
              type="button"
              className="btn-quiet"
              onClick={() => {
                onError(null);
                onChange({ photoPath: null, photoUrl: null });
                chooseButton.current?.focus();
              }}
            >
              {t('photo.remove')}
            </button>
          ) : null}
        </div>

        <span role="status" className="sr-only">
          {uploading ? t('photo.uploading') : ''}
        </span>
      </div>
    </div>
  );
}
