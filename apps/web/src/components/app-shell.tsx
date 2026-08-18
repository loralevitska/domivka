'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';

import { useI18n } from '@/i18n/i18n-context';
import { useHousehold } from '@/lib/household-context';
import { LanguageSwitch } from './language-switch';
import { HouseholdSwitch } from './household-switch';
import { NavLink } from './nav-link';
import type { TranslationKey } from '@/i18n/dictionaries';

const PUBLIC_ROUTES = ['/login', '/register'];

interface NavItem {
  href: string;
  labelKey: TranslationKey;
  icon: string;
}

const NAV: NavItem[] = [
  { href: '/', labelKey: 'nav.home', icon: '🏠' },
  { href: '/search', labelKey: 'nav.search', icon: '🔎' },
  { href: '/rooms', labelKey: 'nav.rooms', icon: '🚪' },
  { href: '/categories', labelKey: 'nav.categories', icon: '🗂️' },
  { href: '/shopping-list', labelKey: 'nav.shopping', icon: '🛒' },
];

/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  КАРКАС ЗАСТОСУНКУ
 *
 *  Дві навігації навмисно:
 *   • на десктопі — горизонтальна вгорі;
 *   • на телефоні — вкладки ВНИЗУ екрана.
 *
 *  Це не косметика. Нижня навігація на мобільному потрапляє в зону великого
 *  пальця; верхня вимагає перехоплювати телефон. Застосунком має бути зручно
 *  користуватись однією рукою, стоячи біля відчиненого холодильника.
 * ─────────────────────────────────────────────────────────────────────────────
 */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useI18n();
  const { isAuthenticated, isLoading } = useHousehold();

  const isPublic = PUBLIC_ROUTES.includes(pathname);

  /**
   * ⚠️ РЕДІРЕКТ — ЛЕГІТИМНИЙ useEffect.
   *
   * Це побічний ефект (навігація), а не обчислення. Робити router.replace()
   * прямо в тілі компонента не можна: рендер має бути чистою функцією,
   * а виклик навігації під час рендеру призведе до попередження React
   * і непередбачуваної поведінки в конкурентному режимі.
   *
   * ⚠️ І ЧЕСНО ПРО ОБМЕЖЕННЯ: це захист ІНТЕРФЕЙСУ, а не даних.
   * Будь-хто може відкрити консоль і викликати fetch напряму. Реальний
   * захист — на бекенді (JwtAuthGuard + перевірка членства). Фронтова
   * перевірка існує лише для зручності користувача.
   */
  useEffect(() => {
    if (!isLoading && !isAuthenticated && !isPublic) {
      router.replace('/login');
    }
  }, [isLoading, isAuthenticated, isPublic, router]);

  if (isPublic) {
    return <main className="mx-auto w-full max-w-md px-4 py-10">{children}</main>;
  }

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sage-200">
        {t('common.loading')}
      </div>
    );
  }

  if (!isAuthenticated) return null;

  return (
    <div className="flex min-h-screen flex-col">
      {/* ── Шапка ── */}
      <header className="sticky top-0 z-30 border-b border-forest-700/70 bg-forest-950/85 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl items-center gap-3 px-4 py-3">
          <Link href="/" className="flex shrink-0 items-center gap-2">
            <span aria-hidden className="text-xl">🌿</span>
            <span className="text-lg font-semibold tracking-tight">{t('app.name')}</span>
          </Link>

          <div className="ml-auto flex items-center gap-2">
            <HouseholdSwitch />
            <LanguageSwitch />
            <Link
              href="/settings"
              aria-label={t('nav.settings')}
              title={t('nav.settings')}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-forest-700 text-sage-200 hover:bg-forest-800"
            >
              <span aria-hidden>⚙️</span>
            </Link>
          </div>
        </div>

        {/* Навігація для широких екранів. hidden md:flex — мобільний
            її не бачить, бо там є нижні вкладки. */}
        <nav className="mx-auto hidden w-full max-w-6xl gap-1 px-4 pb-2 md:flex">
          {NAV.map((item) => (
            <TopNavItem key={item.href} item={item} active={isActive(pathname, item.href)} />
          ))}
          <Link href="/items/new" className="btn-primary ml-auto px-3 text-sm">
            + {t('nav.addItem')}
          </Link>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-5 md:pb-12">{children}</main>

      {/* ── Нижні вкладки: тільки мобільний ── */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t border-forest-700/70 bg-forest-950/95 backdrop-blur md:hidden"
        // pb-[env(safe-area-inset-bottom)] — щоб вкладки не ховались під
        // «домашньою смужкою» на айфонах без кнопки.
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="mx-auto flex max-w-lg items-stretch justify-around">
          {NAV.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <NavLink
                key={item.href}
                href={item.href}
                // aria-current — те, як скрінрідер повідомляє «ви тут».
                // Кольору для цього недостатньо.
                ariaCurrent={active ? 'page' : undefined}
                className={`flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] ${
                  active ? 'text-honey-500' : 'text-sage-200'
                }`}
              >
                <span aria-hidden className="text-lg leading-none">
                  {item.icon}
                </span>
                {t(item.labelKey)}
              </NavLink>
            );
          })}
        </div>
      </nav>

      {/* Плаваюча кнопка «додати» — тільки мобільний */}
      <Link
        href="/items/new"
        aria-label={t('nav.addItem')}
        className="fixed bottom-20 right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-honey-500 text-2xl text-forest-950 shadow-card md:hidden"
        style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
      >
        +
      </Link>
    </div>
  );
}

function TopNavItem({ item, active }: { item: NavItem; active: boolean }) {
  const { t } = useI18n();

  return (
    <NavLink
      href={item.href}
      ariaCurrent={active ? 'page' : undefined}
      className={`rounded-xl px-3 py-2 text-sm transition-colors ${
        active ? 'bg-forest-800 text-honey-500' : 'text-sage-200 hover:bg-forest-800/60'
      }`}
    >
      <span aria-hidden className="mr-1.5">
        {item.icon}
      </span>
      {t(item.labelKey)}
    </NavLink>
  );
}

/** Головна активна тільки при точному збігу, решта — і для вкладених шляхів. */
function isActive(pathname: string, href: string): boolean {
  return href === '/' ? pathname === '/' : pathname.startsWith(href);
}
