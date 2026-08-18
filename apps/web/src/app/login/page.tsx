'use client';

import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { api, ApiError } from '@/lib/api-client';
import { useI18n } from '@/i18n/i18n-context';

export default function LoginPage() {
  const { t } = useI18n();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [email, setEmail] = useState('lora@domivka.local');
  const [password, setPassword] = useState('domivka123');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);
    setBusy(true);

    try {
      await api.post('/auth/login', { email, password });

      // ⚠️ Після входу ОБОВʼЯЗКОВО скинути кеш.
      // Інакше в памʼяті лишиться результат попереднього /auth/me (наприклад,
      // 401 або дані іншого користувача), і застосунок покаже не те.
      // На спільному компʼютері це виглядало б як витік даних.
      await queryClient.invalidateQueries();

      router.replace('/');
    } catch (loginError) {
      setError(
        loginError instanceof ApiError ? loginError.message : 'Не вдалося увійти',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="text-center">
        <div aria-hidden className="text-4xl">
          🌿
        </div>
        <h1 className="mt-2 text-2xl font-semibold">{t('app.name')}</h1>
        <p className="mt-1 text-sm text-sage-200">{t('app.tagline')}</p>
      </div>

      <form onSubmit={handleSubmit} className="card space-y-4 p-5">
        {error ? (
          <p role="alert" className="rounded-xl border border-honey-600/50 bg-honey-500/10 px-4 py-3 text-sm">
            {error}
          </p>
        ) : null}

        <div>
          <label className="label" htmlFor="email">
            {t('auth.email')}
          </label>
          <input
            id="email"
            className="input"
            type="email"
            // autoComplete — не дрібниця: без нього менеджери паролів
            // не підставляють дані, і люди починають вигадувати «Qwerty123».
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
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </div>

        <button type="submit" className="btn-primary w-full" disabled={busy}>
          {busy ? t('common.loading') : t('auth.login')}
        </button>

        <p className="text-center text-sm text-sage-200">
          {t('auth.noAccount')}{' '}
          <Link href="/register" className="text-honey-500 hover:underline">
            {t('auth.register')}
          </Link>
        </p>
      </form>

      <p className="text-center text-xs text-sage-200/70">{t('auth.demoHint')}</p>
    </div>
  );
}
