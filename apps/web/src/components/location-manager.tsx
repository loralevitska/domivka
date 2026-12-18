'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { ApiError } from '@/lib/api-client';
import { kindIcon } from '@/lib/kind-icon';
import { useCreateLocation, useDeleteLocation, useUpdateLocation } from '@/lib/queries';
import { useI18n } from '@/i18n/i18n-context';
import type { LocationKind } from '@/lib/types';
import { EmojiPicker } from './emoji-picker';
import { PhotoInput, type PhotoValue } from './photo-input';

export function LocationManager({
  householdId,
  location,
  parentId,
}: {
  householdId: string;
  location: { id: string; name: string; kind: LocationKind; icon: string | null } & PhotoValue;
  parentId: string | null;
}) {
  const { t } = useI18n();
  const router = useRouter();

  const updateLocation = useUpdateLocation(householdId);
  const createLocation = useCreateLocation(householdId);
  const deleteLocation = useDeleteLocation(householdId);

  const [name, setName] = useState(location.name);
  const [icon, setIcon] = useState(location.icon ?? '');
  // Undefined until the user changes the photo, so a rename never sends it.
  const [newPhoto, setNewPhoto] = useState<PhotoValue | undefined>();
  const [uploading, setUploading] = useState(false);
  const [childName, setChildName] = useState('');
  const [childKind, setChildKind] = useState<LocationKind>('container');
  const [childIcon, setChildIcon] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isDirty =
    name.trim() !== location.name || (icon || null) !== location.icon || newPhoto !== undefined;

  function handleRename(event: FormEvent): void {
    event.preventDefault();
    setError(null);
    setMessage(null);

    updateLocation.mutate(
      {
        locationId: location.id,
        name: name.trim(),
        icon: icon.trim() || null,
        photoPath: newPhoto?.photoPath,
      },
      {
        onSuccess: () => {
          setMessage(t('common.saved'));
          // Keeps a photo picked while this save was running.
          setNewPhoto((current) => (current === newPhoto ? undefined : current));
        },
        onError: (mutationError) =>
          setError(
            mutationError instanceof ApiError && mutationError.isConflict
              ? 'Тут уже є місце з такою назвою'
              : 'Не вдалося зберегти',
          ),
      },
    );
  }

  function handleAddChild(event: FormEvent): void {
    event.preventDefault();
    setError(null);
    setMessage(null);

    createLocation.mutate(
      { name: childName.trim(), kind: childKind, icon: childIcon || null, parentId: location.id },
      {
        onSuccess: () => {
          setChildName('');
          setChildIcon('');
          setMessage(t('common.saved'));
        },
        onError: (mutationError) =>
          setError(
            mutationError instanceof ApiError && mutationError.isConflict
              ? 'Тут уже є місце з такою назвою'
              : 'Не вдалося додати',
          ),
      },
    );
  }

  function handleDelete(): void {
    if (!window.confirm(`${t('rooms.deleteConfirm')}\n\n${t('rooms.deleteWarning')}`)) return;

    deleteLocation.mutate(location.id, {
      onSuccess: () => router.replace(parentId ? `/rooms/${parentId}` : '/rooms'),
      onError: () => setError('Не вдалося видалити'),
    });
  }

  return (
    <details className="card p-4">
      <summary className="cursor-pointer select-none font-medium">
        ⚙️ {t('rooms.manage')}
      </summary>

      <div className="mt-4 space-y-5">
        {message ? (
          <p role="status" className="text-sm text-honey-400">
            ✓ {message}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-honey-400">
            {error}
          </p>
        ) : null}

        <form onSubmit={handleRename} className="space-y-2">
          <label className="label" htmlFor="loc-name">
            {t('rooms.rename')}
          </label>
          <div className="flex gap-2">
            <input
              id="loc-name"
              className="input flex-1"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={80}
              required
            />
            <EmojiPicker value={icon} defaultEmoji={kindIcon(location.kind)} onChange={setIcon} />
          </div>
          <PhotoInput
            value={newPhoto ?? location}
            onChange={(photo) =>
              setNewPhoto(photo.photoPath === location.photoPath ? undefined : photo)
            }
            onError={(photoError) => {
              setMessage(null);
              setError(photoError);
            }}
            onUploadingChange={setUploading}
            removable
          />
          <button
            type="submit"
            className="btn-primary w-full sm:w-auto"
            disabled={!isDirty || !name.trim() || uploading || updateLocation.isPending}
          >
            {updateLocation.isPending ? t('common.saving') : t('common.save')}
          </button>
        </form>

        <form onSubmit={handleAddChild} className="space-y-2 border-t border-forest-700/70 pt-4">
          <label className="label" htmlFor="child-name">
            {t('rooms.addChild')}
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="flex flex-1 gap-2">
              <input
                id="child-name"
                className="input flex-1"
                value={childName}
                onChange={(event) => setChildName(event.target.value)}
                placeholder={t('rooms.namePlaceholder')}
                maxLength={80}
              />
              <EmojiPicker value={childIcon} defaultEmoji={kindIcon(childKind)} onChange={setChildIcon} />
            </div>
            <select
              className="input sm:w-44"
              value={childKind}
              onChange={(event) => setChildKind(event.target.value as LocationKind)}
              aria-label={t('rooms.kind')}
            >
              <option value="container">{t('rooms.kind.container')}</option>
              <option value="furniture">{t('rooms.kind.furniture')}</option>
              <option value="room">{t('rooms.kind.room')}</option>
            </select>
          </div>
          <button
            type="submit"
            className="btn-ghost w-full sm:w-auto"
            disabled={!childName.trim() || createLocation.isPending}
          >
            + {t('common.add')}
          </button>
        </form>

        <div className="border-t border-forest-700/70 pt-4">
          <p className="text-sm font-medium text-sage-200">{t('common.danger')}</p>
          <p className="mt-1 text-xs text-sage-200">{t('rooms.deleteWarning')}</p>
          <button
            type="button"
            onClick={handleDelete}
            disabled={deleteLocation.isPending}
            className="btn-ghost mt-3 border-honey-600/50 text-honey-400"
          >
            🗑️ {t('rooms.delete')}
          </button>
        </div>
      </div>
    </details>
  );
}
