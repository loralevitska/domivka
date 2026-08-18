/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  Спільні типи. Заодно — маленький майстер-клас з TypeScript, який
 *  питають на співбесідах.
 * ─────────────────────────────────────────────────────────────────────────────
 */

/**
 * UNION РЯДКІВ ЗАМІСТЬ enum.
 *
 * Чому не `enum Role { Owner = 'owner' }`:
 *  • enum у TS генерує реальний обʼєкт у рантаймі — зайвий код у бандлі;
 *  • numeric enum узагалі приймає будь-яке число (Role = 42 скомпілюється);
 *  • union рядків серіалізується в JSON як є, без мапінгу;
 *  • `as const` + typeof дає і масив значень для рантайм-перевірки,
 *    і тип для компайл-тайму — одне джерело правди.
 */
export const ROLES = ['owner', 'member'] as const;
export type Role = (typeof ROLES)[number]; // 'owner' | 'member'

export const LOCATION_KINDS = ['room', 'furniture', 'container'] as const;
export type LocationKind = (typeof LOCATION_KINDS)[number];

export const LOCALES = ['uk', 'en'] as const;
export type Locale = (typeof LOCALES)[number];

/**
 * DISCRIMINATED UNION — улюблене питання про TypeScript.
 *
 * Поле `ok` — дискримінатор. Перевірив `if (result.ok)` — і TS сам звузив
 * тип: у гілці true доступне тільки `data`, у гілці false — тільки `error`.
 * Ніяких `result.data!` і опціональних полів, які «начебто є».
 */
export type Result<T, E = string> = { ok: true; data: T } | { ok: false; error: E };

/**
 * Хто зараз робить запит. Кладеться в request.user гардом JwtAuthGuard.
 *
 * ⚠️ Тут НЕМАЄ householdId — і це принципово.
 * Домівка приходить з URL або заголовка, а право на неї перевіряється
 * ОКРЕМО, запитом до memberships. Якби householdId лежав у токені, то
 * після виходу користувача з домівки його старий токен ще тиждень
 * давав би доступ. Токен не можна відкликати — саме тому в ньому має
 * бути мінімум змінюваних даних.
 */
export interface AuthUser {
  id: string;
  email: string;
}

/** Курсор keyset-пагінації: пара (createdAt, id), закодована в base64. */
export interface Cursor {
  createdAt: string;
  id: string;
}

export interface Page<T> {
  items: T[];
  /** null — сторінок більше немає */
  nextCursor: string | null;
}
