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

export function HouseholdProvider({ children }: { children: ReactNode }) {
  const {
    data: user,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['me'],
    queryFn: ({ signal }) => api.get<UserResponse>('/auth/me', signal),

    // Retrying a 401 can't succeed.
    retry: (failureCount, err) => !(err instanceof ApiError && err.isUnauthorized) && failureCount < 2,
    staleTime: 5 * 60 * 1000,
  });

  const [householdId, setHouseholdIdState] = useState<string | null>(null);

  // localStorage is read in an effect: reading it during render would cause a hydration mismatch.
  useEffect(() => {
    if (!user || user.households.length === 0) return;

    const saved = window.localStorage.getItem(STORAGE_KEY);
    const isValid = saved && user.households.some((household) => household.id === saved);

    // The saved household may have been left or deleted.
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
