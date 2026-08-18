'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { api, ApiError } from '@/lib/api-client';
import { useI18n } from '@/i18n/i18n-context';

export default function RegisterPage() {
  const { t } = useI18n();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [householdName, setHouseholdName] = useState('Наша домівка');
  const [inviteCode, setInviteCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  /**
   * Режим реєстрації приходить з сервера.
   *
   * ⚠️ Це виключно ЗРУЧНІСТЬ інтерфейсу: показати потрібне поле або чесно
   * сказати «закрито». Захист — на бекенді (`auth.service.ts →
   * assertRegistrationAllowed`). Сховати поле на фронті й не перевірити на
   * сервері — це не безпека, а декорація: форму можна відправити з консолі
   * за десять секунд.
   */
  const { data: config } = useQuery({
    queryKey: ['auth-config'],
    queryFn: ({ signal }) =>
      api.get<{ registrationMode: 'open' | 'invite' | 'closed' }>('/auth/config', signal),
    staleTime: Infinity, // конфіг не змінюється за життя вкладки
  });

  const mode = config?.registrationMode ?? 'invite';

  // Похідне значення — рахуємо в рендері, без стану й без useEffect.
  const passwordTooShort = password.length > 0 && password.length < 8;

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);
    setBusy(true);

    try {
      // Реєстрація створює одразу все: користувача, домівку, членство,
      // кімнати, категорії й список покупок — однією транзакцією на сервері.
      // Див. apps/api/src/auth/auth.service.ts → register().
      await api.post('/auth/register', {
        name,
        email,
        password,
        householdName,
        inviteCode: inviteCode.trim() || undefined,
      });
      await queryClient.invalidateQueries();
      router.replace('/');
    } catch (registerError) {
      if (registerError instanceof ApiError) {
        // 409 прилітає з унікального індексу на email — його кинула БАЗА,
        // а не перевірка в коді. Саме тому дві одночасні реєстрації на одну
        // пошту не створять двох користувачів.
        setError(
          registerError.isConflict
            ? 'Такий email уже зареєстровано'
            : (registerError.details?.[0]?.message ?? registerError.message),
        );
      } else {
        setError('Не вдалося створити акаунт');
      }
    } finally {
      setBusy(false);
    }
  }

  // Реєстрація вимкнена — не показуємо форму, яку все одно відхилять.
  // Порожній стан із поясненням «що робити далі» замість форми, яка мовчки
  // не працює.
  if (mode === 'closed') {
    return (
      <div className="space-y-6 text-center">
        <div aria-hidden className="text-4xl">
          🔒
        </div>
        <h1 className="text-2xl font-semibold">{t('auth.registrationClosed')}</h1>
        <p className="text-sm text-sage-200">{t('auth.registrationClosedHint')}</p>
        <Link href="/login" className="btn-ghost">
          {t('auth.login')}
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="text-center">
        <div aria-hidden className="text-4xl">
          🌿
        </div>
        <h1 className="mt-2 text-2xl font-semibold">{t('auth.register')}</h1>
      </div>

      <form onSubmit={handleSubmit} className="card space-y-4 p-5">
        {error ? (
          <p role="alert" className="rounded-xl border border-honey-600/50 bg-honey-500/10 px-4 py-3 text-sm">
            {error}
          </p>
        ) : null}

        <div>
          <label className="label" htmlFor="name">
            {t('auth.name')}
          </label>
          <input
            id="name"
            className="input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="name"
            required
          />
        </div>

        <div>
          <label className="label" htmlFor="email">
            {t('auth.email')}
          </label>
          <input
            id="email"
            className="input"
            type="email"
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </div>

        <div>
          <label className="label" htmlFor="password">
            {t('auth.password')}
          </label>
          <input
            id="password"
            className="input"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            minLength={8}
            required
            // aria-describedby звʼязує поле з підказкою, і скрінрідер
            // прочитає її одразу після назви поля, а не окремим блоком.
            aria-describedby="password-hint"
          />
          <p
            id="password-hint"
            className={`mt-1 text-xs ${passwordTooShort ? 'text-honey-400' : 'text-sage-200'}`}
          >
            Мінімум 8 символів
          </p>
        </div>

        <div>
          <label className="label" htmlFor="household">
            {t('auth.householdName')}
          </label>
          <input
            id="household"
            className="input"
            value={householdName}
            onChange={(event) => setHouseholdName(event.target.value)}
            required
          />
          <p className="mt-1 text-xs text-sage-200">{t('settings.householdHint')}</p>
        </div>

        {mode === 'invite' ? (
          <div>
            <label className="label" htmlFor="invite">
              {t('auth.inviteCode')}
            </label>
            <input
              id="invite"
              className="input"
              value={inviteCode}
              onChange={(event) => setInviteCode(event.target.value)}
              required
              // autoComplete="off" — код не має зберігатись у автозаповненні
              // браузера разом із паролями.
              autoComplete="off"
              aria-describedby="invite-hint"
            />
            <p id="invite-hint" className="mt-1 text-xs text-sage-200">
              {t('auth.inviteHint')}
            </p>
          </div>
        ) : null}

        <button
          type="submit"
          className="btn-primary w-full"
          disabled={busy || passwordTooShort || (mode === 'invite' && !inviteCode.trim())}
        >
          {busy ? t('common.loading') : t('auth.register')}
        </button>

        <p className="text-center text-sm text-sage-200">
          {t('auth.hasAccount')}{' '}
          <Link href="/login" className="text-honey-500 hover:underline">
            {t('auth.login')}
          </Link>
        </p>
      </form>
    </div>
  );
}
