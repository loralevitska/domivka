'use client';

import { useState, type FormEvent } from 'react';

import { EmojiPicker } from '@/components/emoji-picker';
import { LocationTree } from '@/components/location-tree';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { ApiError } from '@/lib/api-client';
import { useHousehold } from '@/lib/household-context';
import { kindIcon } from '@/lib/kind-icon';
import { useCreateLocation, useLocationTree } from '@/lib/queries';
import { useI18n } from '@/i18n/i18n-context';
import type { LocationNode } from '@/lib/types';

export default function RoomsPage() {
  const { t } = useI18n();
  const { householdId } = useHousehold();
  const { data, isLoading, isError, refetch } = useLocationTree(householdId);

  const createLocation = useCreateLocation(householdId ?? '');

  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');
  const [kind, setKind] = useState<'room' | 'furniture' | 'container'>('room');
  const [icon, setIcon] = useState('');
  const [error, setError] = useState<string | null>(null);

  function handleAdd(event: FormEvent): void {
    event.preventDefault();
    if (!householdId) return;
    setError(null);

    createLocation.mutate(
      { name: name.trim(), kind, icon: icon || null, parentId: parentId || null },
      {
        onSuccess: () => {
          setName('');
          setIcon('');
        },
        onError: (addError) =>
          setError(
            addError instanceof ApiError && addError.isConflict
              ? 'Місце з такою назвою тут уже є'
              : 'Не вдалося додати місце',
          ),
      },
    );
  }

  const flat = flatten(data ?? []);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">{t('rooms.title')}</h1>
        <p className="mt-1 text-sage-200">{t('rooms.subtitle')}</p>
      </header>

      <form onSubmit={handleAdd} className="card space-y-3 p-4">
        <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
          <div className="flex gap-2">
            <input
              className="input flex-1"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t('rooms.namePlaceholder')}
              aria-label={t('rooms.add')}
              required
              maxLength={80}
            />
            <EmojiPicker value={icon} defaultEmoji={kindIcon(kind)} onChange={setIcon} />
          </div>

          <select
            className="input sm:w-44"
            value={kind}
            onChange={(event) => setKind(event.target.value as typeof kind)}
            aria-label={t('rooms.kind')}
          >
            <option value="room">{t('rooms.kind.room')}</option>
            <option value="furniture">{t('rooms.kind.furniture')}</option>
            <option value="container">{t('rooms.kind.container')}</option>
          </select>

          <select
            className="input sm:w-52"
            value={parentId}
            onChange={(event) => setParentId(event.target.value)}
            aria-label={t('rooms.parent')}
          >
            <option value="">{t('rooms.parentNone')}</option>
            {flat.map((location) => (
              <option key={location.id} value={location.id}>
                {' '.repeat(location.depth * 3)}
                {location.name}
              </option>
            ))}
          </select>
        </div>

        {error ? (
          <p role="alert" className="text-sm text-honey-400">
            {error}
          </p>
        ) : null}

        <button type="submit" className="btn-primary w-full sm:w-auto" disabled={createLocation.isPending || !name.trim()}>
          + {t('rooms.add')}
        </button>
      </form>

      {isLoading ? <LoadingState /> : null}
      {isError ? <ErrorState onRetry={() => void refetch()} /> : null}

      {data ? (
        data.length === 0 ? (
          <EmptyState icon="🚪" title={t('rooms.empty')} text={t('rooms.subtitle')} />
        ) : (
          <div className="card p-3">
            <LocationTree nodes={data} />
          </div>
        )
      ) : null}
    </div>
  );
}

function flatten(nodes: LocationNode[], depth = 0): Array<{ id: string; name: string; depth: number }> {
  return nodes.flatMap((node) => [
    { id: node.id, name: node.name, depth },
    ...flatten(node.children, depth + 1),
  ]);
}
