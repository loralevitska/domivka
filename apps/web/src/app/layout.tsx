import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';

import { Providers } from './providers';
import { AppShell } from '@/components/app-shell';
import { ServiceWorkerRegistration } from '@/components/service-worker';
import { LOCALES, type Locale } from '@/i18n/dictionaries';
import './globals.css';

export const metadata: Metadata = {
  title: 'Домівка — що вдома і де воно лежить',
  description:
    'Домашній інвентар: речі, продукти, місця зберігання, список покупок. Українською та англійською.',

  appleWebApp: {
    capable: true,
    title: 'Домівка',
    statusBarStyle: 'black-translucent',
  },

  // A private household tool: item names must not show up in search results.
  robots: { index: false, follow: false },

  formatDetection: {
    // Stops Safari turning quantities and prices into phone links.
    telephone: false,
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0F1611',
  // Enables env(safe-area-inset-*), which the bottom navigation relies on.
  viewportFit: 'cover',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const raw = cookieStore.get('locale')?.value;

  // The cookie is client input, so only known locales are accepted.
  const locale: Locale = LOCALES.includes(raw as Locale) ? (raw as Locale) : 'uk';

  return (
    <html lang={locale} className="h-full">
      <body className="min-h-full bg-forest-950 text-cream antialiased">
        <Providers locale={locale}>
          <AppShell>{children}</AppShell>
        </Providers>
        <ServiceWorkerRegistration />
      </body>
    </html>
  );
}
