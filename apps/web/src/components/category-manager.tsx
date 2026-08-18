'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { ApiError } from '@/lib/api-client';
import { useCreateCategory, useDeleteCategory, useUpdateCategory } from '@/lib/queries';
import { useI18n } from '@/i18n/i18n-context';

/**
 * Перейменування, зміна значка й видалення категорії.
 *
 * ⚠️ Видалення категорії НЕ видаляє речі: у схемі стоїть `onDelete: SetNull`
 * (див. prisma/schema.prisma → Item.category). Речі просто лишаються без
 * категорії. Це свідомий вибір на користь збереження даних — і саме те,
 * що написано в попередженні. Користувач має розуміти наслідок ДО дії,
 * а не дізнатись про нього після.
 */
export function CategoryManager({
  householdId,
  category,
}: {
  householdId: string;
  category: { id: string; name: string; icon: string | null };
}) {
  const { t } = useI18n();
  const router = useRouter();

  const updateCategory = useUpdateCategory(householdId);
  const deleteCategory = useDeleteCategory(householdId);

  const [name, setName] = useState(category.name);
  const [icon, setIcon] = useState(category.icon ?? '');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isDirty = name.trim() !== category.name || (icon || null) !== category.icon;

  function handleSave(event: FormEvent): void {
    event.preventDefault();
    setError(null);
    setMessage(null);

    updateCategory.mutate(
      { categoryId: category.id, name: name.trim(), icon: icon.trim() || null },
      {
        onSuccess: () => setMessage(t('common.saved')),
        onError: (mutationError) =>
          setError(
            mutationError instanceof ApiError && mutationError.isConflict
              ? 'Категорія з такою назвою вже є'
              : 'Не вдалося зберегти',
          ),
      },
    );
  }

  function handleDelete(): void {
    if (!window.confirm(`${t('categories.deleteConfirm')}\n\n${t('categories.deleteWarning')}`)) return;

    deleteCategory.mutate(category.id, {
      onSuccess: () => router.replace('/categories'),
      onError: () => setError('Не вдалося видалити'),
    });
  }

  return (
    <details className="card p-4">
      <summary className="cursor-pointer select-none font-medium">
        ⚙️ {t('categories.rename')} / {t('common.delete')}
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

        <form onSubmit={handleSave} className="space-y-2">
          <label className="label" htmlFor="cat-name">
            {t('categories.name')}
          </label>
          <div className="flex gap-2">
            <input
              id="cat-name"
              className="input flex-1"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={60}
              required
            />
            <input
              className="input w-20 text-center"
              value={icon}
              onChange={(event) => setIcon(event.target.value)}
              maxLength={2}
              aria-label={t('categories.icon')}
              placeholder="📦"
            />
          </div>
          <button
            type="submit"
            className="btn-primary w-full sm:w-auto"
            disabled={!isDirty || !name.trim() || updateCategory.isPending}
          >
            {updateCategory.isPending ? t('common.saving') : t('common.save')}
          </button>
        </form>

        <div className="border-t border-forest-700/70 pt-4">
          <p className="text-sm font-medium text-sage-200">{t('common.danger')}</p>
          <p className="mt-1 text-xs text-sage-200">{t('categories.deleteWarning')}</p>
          <button
            type="button"
            onClick={handleDelete}
            disabled={deleteCategory.isPending}
            className="btn-ghost mt-3 border-honey-600/50 text-honey-400"
          >
            🗑️ {t('categories.delete')}
          </button>
        </div>
      </div>
    </details>
  );
}

/**
 * Форма створення категорії — окремий експорт, бо живе на іншій сторінці.
 *
 * ⚠️ slug на бекенді генерується автоматично з назви (транслітерація
 * кирилиці → латиниця, див. categories.service.ts → slugify). Питати його
 * в користувача не треба: це технічна деталь, яка нікому, крім URL, не
 * потрібна. Хороший інтерфейс не просить людину заповнювати те, що система
 * може вивести сама.
 */
export function CategoryCreateForm({ householdId }: { householdId: string }) {
  const { t } = useI18n();
  const createCategory = useCreateCategory(householdId);

  const [name, setName] = useState('');
  const [icon, setIcon] = useState('');
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent): void {
    event.preventDefault();
    setError(null);

    createCategory.mutate(
      { name: name.trim(), icon: icon.trim() || null },
      {
        onSuccess: () => {
          setName('');
          setIcon('');
        },
        onError: (mutationError) =>
          setError(
            mutationError instanceof ApiError && mutationError.isConflict
              ? 'Така категорія вже є'
              : 'Не вдалося створити',
          ),
      },
    );
  }

  return (
    <form onSubmit={handleSubmit} className="card space-y-3 p-4">
      <div className="flex gap-2">
        <input
          className="input flex-1"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={t('categories.namePlaceholder')}
          aria-label={t('categories.name')}
          maxLength={60}
          required
        />
        <input
          className="input w-20 text-center"
          value={icon}
          onChange={(event) => setIcon(event.target.value)}
          maxLength={2}
          aria-label={t('categories.icon')}
          placeholder="🧂"
        />
      </div>

      {error ? (
        <p role="alert" className="text-sm text-honey-400">
          {error}
        </p>
      ) : null}

      <button
        type="submit"
        className="btn-primary w-full sm:w-auto"
        disabled={!name.trim() || createCategory.isPending}
      >
        + {t('categories.add')}
      </button>
    </form>
  );
}
