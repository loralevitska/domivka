'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { ApiError } from '@/lib/api-client';
import { useCreateLocation, useDeleteLocation, useUpdateLocation } from '@/lib/queries';
import { useI18n } from '@/i18n/i18n-context';

type Kind = 'room' | 'furniture' | 'container';

/**
 * ═════════════════════════════════════════════════════════════════════════════
 *  КЕРУВАННЯ МІСЦЕМ: перейменувати, додати всередину, видалити
 *
 *  ── ЧОМУ ЦЕ ТУТ, А НЕ В ДЕРЕВІ НА /rooms ─────────────────────────────────
 *  Дерево — це навігація: подивитись, куди йти. Керування — окремий намір.
 *  Якщо повісити «видалити» на кожен вузол дерева, то на телефоні люди
 *  регулярно вбиватимуть кімнати замість того, щоб у них зайти.
 *  Правило: небезпечні дії живуть на сторінці обʼєкта, а не в списку.
 *
 *  ── ПРО ПІДТВЕРДЖЕННЯ ВИДАЛЕННЯ ──────────────────────────────────────────
 *  Видалення каскадне: разом із «Кухнею» зникнуть «Холодильник» і «Морозилка».
 *  Тому попередження говорить не «ви впевнені?», а що САМЕ станеться.
 *  «Ви впевнені?» — найменш корисний текст в інтерфейсі: він не додає
 *  жодної інформації, і люди тиснуть «так» не читаючи.
 *
 *  Речі при цьому НЕ видаляються — у схемі стоїть onDelete: SetNull.
 *  Втратити місце зберігання не страшно, втратити саму річ — страшно.
 * ═════════════════════════════════════════════════════════════════════════════
 */
export function LocationManager({
  householdId,
  location,
  parentId,
}: {
  householdId: string;
  location: { id: string; name: string; kind: string; icon: string | null };
  /** Куди повертатись після видалення. */
  parentId: string | null;
}) {
  const { t } = useI18n();
  const router = useRouter();

  const updateLocation = useUpdateLocation(householdId);
  const createLocation = useCreateLocation(householdId);
  const deleteLocation = useDeleteLocation(householdId);

  const [name, setName] = useState(location.name);
  const [icon, setIcon] = useState(location.icon ?? '');
  const [childName, setChildName] = useState('');
  const [childKind, setChildKind] = useState<Kind>('container');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Похідне значення — рахуємо в рендері. Ніякого useState + useEffect
  // для «чи змінилось» (див. розбір в item-form.tsx).
  const isDirty = name.trim() !== location.name || (icon || null) !== location.icon;

  function handleRename(event: FormEvent): void {
    event.preventDefault();
    setError(null);
    setMessage(null);

    updateLocation.mutate(
      { locationId: location.id, name: name.trim(), icon: icon.trim() || null },
      {
        onSuccess: () => setMessage(t('common.saved')),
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
      { name: childName.trim(), kind: childKind, parentId: location.id },
      {
        onSuccess: () => {
          setChildName('');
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
      // Після видалення сторінки, на якій стоїмо, лишатись тут не можна —
      // наступний запит поверне 404. Ідемо до батька або в список кімнат.
      onSuccess: () => router.replace(parentId ? `/rooms/${parentId}` : '/rooms'),
      onError: () => setError('Не вдалося видалити'),
    });
  }

  return (
    <details className="card p-4">
      {/* <details>/<summary> — нативний розкривач: працює з клавіатури,
          читається скрінрідером і не потребує жодного JS. Керування
          згорнуте за замовчуванням, щоб не заважати головному сценарію
          «зайшла подивитись, що лежить». */}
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

        {/* ── Перейменування ── */}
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
            <input
              className="input w-20 text-center"
              value={icon}
              onChange={(event) => setIcon(event.target.value)}
              // maxLength={2}, бо емодзі — це часто дві code units.
              maxLength={2}
              aria-label={t('categories.icon')}
              placeholder="📦"
            />
          </div>
          <button
            type="submit"
            className="btn-primary w-full sm:w-auto"
            // Кнопка неактивна, поки нічого не змінилось — щоб не робити
            // запит, який нічого не робить.
            disabled={!isDirty || !name.trim() || updateLocation.isPending}
          >
            {updateLocation.isPending ? t('common.saving') : t('common.save')}
          </button>
        </form>

        {/* ── Додати всередину ── */}
        <form onSubmit={handleAddChild} className="space-y-2 border-t border-forest-700/70 pt-4">
          <label className="label" htmlFor="child-name">
            {t('rooms.addChild')}
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="child-name"
              className="input flex-1"
              value={childName}
              onChange={(event) => setChildName(event.target.value)}
              placeholder={t('rooms.namePlaceholder')}
              maxLength={80}
            />
            <select
              className="input sm:w-44"
              value={childKind}
              onChange={(event) => setChildKind(event.target.value as Kind)}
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

        {/* ── Небезпечна зона ── */}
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
