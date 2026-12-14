'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';

import { I18nProvider } from '@/i18n/i18n-context';
import { HouseholdProvider } from '@/lib/household-context';
import type { Locale } from '@/i18n/dictionaries';

export function Providers({ locale, children }: { locale: Locale; children: ReactNode }) {
  // One client per mount, so server requests never share a cache between users.
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60_000,

            refetchOnWindowFocus: false,

            retry: 1,
          },
          mutations: {
            // Mutations are not idempotent unless they send an Idempotency-Key.
            retry: 0,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <I18nProvider initialLocale={locale}>
        <HouseholdProvider>{children}</HouseholdProvider>
      </I18nProvider>
    </QueryClientProvider>
  );
}
