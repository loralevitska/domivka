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

  // ── PWA / iOS ────────────────────────────────────────────────────────────
  // Маніфест Next підключає сам (app/manifest.ts), а ось iOS досі живе
  // власними meta-тегами й манифест читає лише частково.
  appleWebApp: {
    capable: true, // запуск без адресного рядка з домашнього екрана
    title: 'Домівка',
    // 'black-translucent' — контент іде під системну панель. Для темного
    // фону виглядає найкраще; світлий інтерфейс з таким значенням ламається.
    statusBarStyle: 'black-translucent',
  },

  // ⚠️ Пошуковикам тут робити нічого: це приватний сімейний інструмент.
  // Заборона індексації — не «про SEO», а про приватність: у назвах речей
  // цілком може бути те, чого не хочеться бачити у видачі Google.
  robots: { index: false, follow: false },

  formatDetection: {
    // Інакше Safari перетворює будь-яку послідовність цифр (кількість,
    // ціну) на посилання «подзвонити». Виглядає зламано.
    telephone: false,
  },
};

export const viewport: Viewport = {
  // width=device-width + initial-scale=1 — без цього мобільний браузер
  // рендерить сторінку як десктопну й масштабує. Одна з тих речей, без якої
  // «адаптивність» не працює взагалі, скільки б медіа-запитів не написати.
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0F1611',
  // viewport-fit=cover — щоб контент заходив під «чубчик» і під домашню
  // смужку айфона. Саме це вмикає env(safe-area-inset-*) у CSS, яким
  // нижня навігація відсувається від системної смужки (app-shell.tsx).
  // Без цього рядка safe-area-inset завжди дорівнює нулю.
  viewportFit: 'cover',
};

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  КОРЕНЕВИЙ ЛЕЙАУТ — СЕРВЕРНИЙ КОМПОНЕНТ
 *
 *  Тут немає 'use client', тому цей код виконується на сервері й у бандл
 *  браузера не потрапляє.
 *
 *  Навіщо саме тут читати куку з мовою: щоб <html lang> був правильним
 *  уже в першому байті HTML. Якби мову визначали на клієнті в useEffect,
 *  сторінка встигла б блимнути іншою мовою (FOUC), а пошуковики й
 *  скрінрідери бачили б неправильну.
 * ─────────────────────────────────────────────────────────────────────────────
 */
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const raw = cookieStore.get('locale')?.value;

  // ⚠️ Кука приходить від клієнта, тобто це НЕДОВІРЕНІ дані.
  // Перевіряємо, що значення входить у білий список, а не підставляємо як є.
  // Той самий принцип, що й з валідацією тіла запиту на бекенді.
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
