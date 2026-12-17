'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { ApiError } from '@/lib/api-client';
import { useCreateCategory, useDeleteCategory, useUpdateCategory } from '@/lib/queries';
import { useI18n } from '@/i18n/i18n-context';

// Deleting a category keeps its items (onDelete: SetNull).
export function CategoryManager({
  householdId,
  category,
  hasSubcategories,
}: {
  householdId: string;
  category: { id: string; name: string; icon: string | null; parent: { id: string } | null };
  hasSubcategories: boolean;
}) {
  const { t } = useI18n();
  const router = useRouter();

  const updateCategory = useUpdateCategory(householdId);
  const deleteCategory = useDeleteCategory(householdId);

  const [name, setName] = useState(category.name);
  const [icon, setIcon] = useState(category.icon ?? '');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { parent } = category;
  const deleteWarning = t(
    hasSubcategories ? 'categories.deleteWithSubcategoriesWarning' : 'categories.deleteWarning',
  );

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
    const question = t(parent ? 'categories.deleteSubcategoryConfirm' : 'categories.deleteConfirm');
    if (!window.confirm(`${question}\n\n${deleteWarning}`)) return;

    deleteCategory.mutate(category.id, {
      onSuccess: () => router.replace(parent ? `/categories/${parent.id}` : '/categories'),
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
            {t(parent ? 'categories.subcategoryName' : 'categories.name')}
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
          <p className="mt-1 text-xs text-sage-200">{deleteWarning}</p>
          <button
            type="button"
            onClick={handleDelete}
            disabled={deleteCategory.isPending}
            className="btn-ghost mt-3 border-honey-600/50 text-honey-400"
          >
            🗑️ {t(parent ? 'categories.deleteSubcategory' : 'categories.delete')}
          </button>
        </div>
      </div>
    </details>
  );
}

export function CategoryCreateForm({
  householdId,
  parentId,
}: {
  householdId: string;
  parentId?: string;
}) {
  const { t } = useI18n();
  const createCategory = useCreateCategory(householdId);

  const [name, setName] = useState('');
  const [icon, setIcon] = useState('');
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent): void {
    event.preventDefault();
    setError(null);

    createCategory.mutate(
      { name: name.trim(), icon: icon.trim() || null, parentId },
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
          placeholder={t(parentId ? 'categories.subcategoryPlaceholder' : 'categories.namePlaceholder')}
          aria-label={t(parentId ? 'categories.subcategoryName' : 'categories.name')}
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
        + {t(parentId ? 'categories.addSubcategory' : 'categories.add')}
      </button>
    </form>
  );
}
