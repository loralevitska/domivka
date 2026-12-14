export const ROLES = ['owner', 'member'] as const;
export type Role = (typeof ROLES)[number];

export const LOCATION_KINDS = ['room', 'furniture', 'container'] as const;
export type LocationKind = (typeof LOCATION_KINDS)[number];

export const LOCALES = ['uk', 'en'] as const;
export type Locale = (typeof LOCALES)[number];

export type Result<T, E = string> = { ok: true; data: T } | { ok: false; error: E };

export interface AuthUser {
  id: string;
  email: string;
}

export interface Cursor {
  createdAt: string;
  id: string;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}
