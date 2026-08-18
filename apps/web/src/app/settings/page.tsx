'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { LanguageSwitch } from '@/components/language-switch';
import { ErrorState, LoadingState } from '@/components/states';
import { api, ApiError } from '@/lib/api-client';
import { useHousehold } from '@/lib/household-context';
import { queryKeys, useHouseholdDetail, useHouseholds } from '@/lib/queries';
import { useI18n } from '@/i18n/i18n-context';

export default function SettingsPage() {
  const { t } = useI18n();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { householdId, user, setHouseholdId } = useHousehold();

  const { data: households, isLoading, isError, refetch } = useHouseholds();
  const { data: current } = useHouseholdDetail(householdId);

  const [newHousehold, setNewHousehold] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  async function addHousehold(event: FormEvent): Promise<void> {
    event.preventDefault();
    setMessage(null);

    try {
      const created = await api.post<{ id: string }>('/households', {
        name: newHousehold.trim(),
        withDefaults: true,
      });
      setNewHousehold('');

      // Оновлюємо і список домівок, і /auth/me — бо перемикач домівок
      // у шапці бере дані саме звідти. Забути другу інвалідацію = нова
      // домівка створилась, але в перемикачі її немає до перезавантаження.
      await queryClient.invalidateQueries({ queryKey: queryKeys.households });
      await queryClient.invalidateQueries({ queryKey: queryKeys.me });

      setHouseholdId(created.id);
    } catch {
      setMessage('Не вдалося створити домівку');
    }
  }

  async function addMember(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!householdId) return;
    setMessage(null);

    try {
      await api.post(`/households/${householdId}/members`, { email: memberEmail.trim() });
      setMemberEmail('');
      await queryClient.invalidateQueries({ queryKey: queryKeys.household(householdId) });
      setMessage('✓ Учасника додано');
    } catch (error) {
      setMessage(
        error instanceof ApiError
          ? error.isConflict
            ? 'Ця людина вже має доступ'
            : error.message
          : 'Не вдалося додати учасника',
      );
    }
  }

  async function logout(): Promise<void> {
    await api.post('/auth/logout');
    // Повне очищення кешу при виході — обовʼязково.
    // Інакше дані попереднього користувача лишаються в памʼяті вкладки
    // й покажуться наступному, поки не протухнуть.
    queryClient.clear();
    router.replace('/login');
  }

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <h1 className="text-2xl font-semibold tracking-tight">{t('settings.title')}</h1>

      {message ? (
        <p role="status" className="rounded-xl border border-forest-700 bg-forest-900/60 px-4 py-3 text-sm">
          {message}
        </p>
      ) : null}

      <section className="card space-y-3 p-4">
        <h2 className="font-medium">{t('settings.language')}</h2>
        <LanguageSwitch />
      </section>

      <section className="card space-y-4 p-4">
        <h2 className="font-medium">{t('settings.households')}</h2>
        <p className="text-sm text-sage-200">{t('settings.householdHint')}</p>

        {isLoading ? <LoadingState rows={2} /> : null}
        {isError ? <ErrorState onRetry={() => void refetch()} /> : null}

        <ul className="divide-y divide-forest-700/70">
          {(households ?? []).map((household) => (
            <li key={household.id} className="flex items-center gap-3 py-3">
              <button
                type="button"
                onClick={() => setHouseholdId(household.id)}
                className={`flex-1 text-left ${household.id === householdId ? 'text-honey-500' : ''}`}
              >
                <span className="block font-medium">{household.name}</span>
                <span className="text-sm text-sage-200 tabular-nums">
                  {household.counts.items} · {household.counts.locations} · {household.counts.members}
                </span>
              </button>
              <span className="chip">
                {household.role === 'owner' ? t('settings.owner') : t('settings.member')}
              </span>
            </li>
          ))}
        </ul>

        <form onSubmit={addHousehold} className="flex gap-2">
          <input
            className="input flex-1"
            value={newHousehold}
            onChange={(event) => setNewHousehold(event.target.value)}
            placeholder="Дім батьків"
            aria-label={t('settings.addHousehold')}
            maxLength={80}
          />
          <button type="submit" className="btn-primary px-5" disabled={!newHousehold.trim()}>
            +
          </button>
        </form>
      </section>

      {current ? (
        <section className="card space-y-4 p-4">
          <h2 className="font-medium">
            {t('settings.members')} — {current.name}
          </h2>

          <ul className="divide-y divide-forest-700/70">
            {current.members.map((member) => (
              <li key={member.id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{member.name}</span>
                  <span className="block truncate text-sm text-sage-200">{member.email}</span>
                </div>
                <span className="chip shrink-0">
                  {member.role === 'owner' ? t('settings.owner') : t('settings.member')}
                </span>
              </li>
            ))}
          </ul>

          {current.role === 'owner' ? (
            <form onSubmit={addMember} className="space-y-2">
              <label className="label" htmlFor="member-email">
                {t('settings.addMember')}
              </label>
              <div className="flex gap-2">
                <input
                  id="member-email"
                  className="input flex-1"
                  type="email"
                  inputMode="email"
                  value={memberEmail}
                  onChange={(event) => setMemberEmail(event.target.value)}
                  placeholder="partner@domivka.local"
                />
                <button type="submit" className="btn-primary px-5" disabled={!memberEmail.trim()}>
                  +
                </button>
              </div>
              <p className="text-xs text-sage-200">
                Людина має спершу зареєструватись — тоді її можна додати за поштою.
              </p>
            </form>
          ) : null}
        </section>
      ) : null}

      <section className="card space-y-3 p-4">
        <h2 className="font-medium">{user?.name}</h2>
        <p className="text-sm text-sage-200">{user?.email}</p>
        <button type="button" onClick={() => void logout()} className="btn-ghost">
          {t('auth.logout')}
        </button>
      </section>
    </div>
  );
}
