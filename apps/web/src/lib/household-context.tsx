'use client';

import { useQuery } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { api, ApiError } from './api-client';
import type { UserResponse } from './types';

interface HouseholdContextValue {
  user: UserResponse | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  householdId: string | null;
  households: UserResponse['households'];
  setHouseholdId: (id: string) => void;
}

const HouseholdContext = createContext<HouseholdContextValue | null>(null);

const STORAGE_KEY = 'domivka.householdId';

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  ХТО Я І В ЯКІЙ ДОМІВЦІ ПРАЦЮЮ
 *
 *  Тут є один важливий момент про те, ЩО є станом, а що — кешем сервера.
 *
 *  • `user` — це НЕ стан застосунку. Це дані сервера, тому вони живуть
 *    у React Query (кеш, дедуплікація, ревалідація — усе безкоштовно).
 *  • `householdId` — а ось це справжній клієнтський стан: вибір користувача,
 *    якого на сервері немає. Йому місце в useState.
 *
 *  💡 ФОРМУЛЮВАННЯ ДЛЯ СПІВБЕСІДИ:
 *  «Більшість того, що кладуть у Redux, — це не стан застосунку, а кеш
 *   серверних даних. Йому місце в React Query, і тоді глобального стану
 *   лишається на два-три поля.» У цьому проєкті глобального стану рівно
 *   два: мова й активна домівка. Redux тут не потрібен взагалі.
 * ─────────────────────────────────────────────────────────────────────────────
 */
export function HouseholdProvider({ children }: { children: ReactNode }) {
  const {
    data: user,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['me'],
    queryFn: ({ signal }) => api.get<UserResponse>('/auth/me', signal),

    // 401 — це не «помилка мережі», це «ти не залогінена».
    // Ретраїти тут безглуздо: результат не зміниться, а користувач
    // чекатиме три зайві спроби.
    retry: (failureCount, err) => !(err instanceof ApiError && err.isUnauthorized) && failureCount < 2,
    staleTime: 5 * 60 * 1000,
  });

  const [householdId, setHouseholdIdState] = useState<string | null>(null);

  /**
   * ⚠️ ЧОМУ САМЕ useEffect, І ЧОМУ ЙОГО ТУТ СКЛАДНО УНИКНУТИ.
   *
   * localStorage не існує під час серверного рендеру. Прочитати його
   * в useState(() => localStorage.getItem(...)) не можна: на сервері впаде,
   * а якщо обгорнути перевіркою — серверний і клієнтський HTML розійдуться
   * і React лаятиметься на hydration mismatch.
   *
   * Тому: перший рендер без значення, потім ефект синхронізує з localStorage.
   * Це ЛЕГІТИМНИЙ useEffect — синхронізація із зовнішньою системою
   * (сховищем браузера), а не обчислення похідного стану.
   *
   * 💡 А ось НЕЛЕГІТИМНІ useEffect, які трапляються найчастіше:
   *   • обчислити похідне значення (filtered = items.filter(...))
   *     → рахуй прямо в рендері або useMemo;
   *   • зреагувати на клік користувача
   *     → роби в обробнику події;
   *   • скинути стан при зміні пропа
   *     → передай key на компонент, React перемонтує його сам.
   */
  useEffect(() => {
    if (!user || user.households.length === 0) return;

    const saved = window.localStorage.getItem(STORAGE_KEY);
    const isValid = saved && user.households.some((household) => household.id === saved);

    // Якщо збережена домівка зникла (вийшла з неї, видалили) — беремо першу.
    // Інакше застосунок мовчки показував би порожній екран і 404 на всі запити.
    setHouseholdIdState(isValid ? saved : (user.households[0]?.id ?? null));
  }, [user]);

  const value = useMemo<HouseholdContextValue>(
    () => ({
      user: user ?? null,
      isLoading,
      isAuthenticated: Boolean(user) && !error,
      householdId,
      households: user?.households ?? [],
      setHouseholdId: (id: string) => {
        setHouseholdIdState(id);
        window.localStorage.setItem(STORAGE_KEY, id);
      },
    }),
    [user, isLoading, error, householdId],
  );

  return <HouseholdContext.Provider value={value}>{children}</HouseholdContext.Provider>;
}

export function useHousehold(): HouseholdContextValue {
  const context = useContext(HouseholdContext);
  if (!context) throw new Error('useHousehold має викликатись усередині <HouseholdProvider>');
  return context;
}
