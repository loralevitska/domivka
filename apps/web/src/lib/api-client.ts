/**
 * ═════════════════════════════════════════════════════════════════════════════
 *  КЛІЄНТ API
 *
 *  Одна обгортка над fetch на весь застосунок. Навіщо, якщо fetch і так є:
 *   • одне місце для базового шляху, заголовків і кук;
 *   • одне місце, де помилка HTTP перетворюється на виняток (fetch сам
 *     НЕ кидає на 404/500 — це найпоширеніша помилка новачків);
 *   • одне місце для Idempotency-Key;
 *   • одне місце, куди колись додасться авто-рефреш токена.
 * ═════════════════════════════════════════════════════════════════════════════
 */

/** Нормалізована помилка API. Наслідується від Error, щоб працював instanceof. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: Array<{ path: string; message: string }>,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  get isUnauthorized(): boolean {
    return this.status === 401;
  }

  /** 409 — конфлікт: дубль, застаріла версія, не вистачає залишку. */
  get isConflict(): boolean {
    return this.status === 409;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Прокидається з React Query — див. коментар нижче. */
  signal?: AbortSignal;
  idempotencyKey?: string;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, signal, idempotencyKey } = options;

  const headers: Record<string, string> = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (idempotencyKey) headers['idempotency-key'] = idempotencyKey;

  const response = await fetch(`/api${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),

    // ⚠️ БЕЗ ЦЬОГО РЯДКА НЕ ПРАЦЮВАТИМЕ АВТОРИЗАЦІЯ.
    // fetch за замовчуванням НЕ шле куки. Токен у нас у httpOnly-куці,
    // тому credentials: 'include' обовʼязковий.
    credentials: 'include',

    /**
     * signal — ключ до скасування запитів.
     * React Query передає сюди свій AbortSignal, і коли компонент
     * розмонтувався або запит став неактуальним, браузер РЕАЛЬНО обриває
     * зʼєднання. Без цього «скасований» запит усе одно доїжджає до сервера
     * і витрачає його ресурси.
     * Практична демонстрація — components/search-box.tsx.
     */
    signal,
  });

  // 204 No Content: тіла немає, .json() кине SyntaxError.
  if (response.status === 204) return undefined as T;

  // ⚠️ fetch НЕ кидає помилку на 4xx/5xx. `await fetch(...)` успішно
  // повернеться і з 500. Перевіряти response.ok — обовʼязково,
  // інакше помилка тихо поїде далі як «дані».
  const payload = (await response.json().catch(() => null)) as
    | { error?: string; message?: string; details?: Array<{ path: string; message: string }> }
    | null;

  if (!response.ok) {
    throw new ApiError(
      response.status,
      payload?.error ?? 'UNKNOWN',
      payload?.message ?? `Помилка ${response.status}`,
      payload?.details,
    );
  }

  return payload as T;
}

/**
 * Генератор ключів ідемпотентності.
 *
 * ⚠️ Ключ належить НАМІРУ, а не спробі. Тобто генерувати його треба один раз
 * на дію користувача, а при ретраї слати ТОЙ САМИЙ. Якщо генерувати новий
 * ключ на кожну спробу — сенс втрачається повністю, бо сервер сприйматиме
 * ретрай як нову операцію.
 */
export const newIdempotencyKey = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

export const api = {
  get: <T>(path: string, signal?: AbortSignal) => request<T>(path, { signal }),

  post: <T>(path: string, body?: unknown, options?: { idempotencyKey?: string; signal?: AbortSignal }) =>
    request<T>(path, { method: 'POST', body, ...options }),

  patch: <T>(path: string, body?: unknown, signal?: AbortSignal) =>
    request<T>(path, { method: 'PATCH', body, signal }),

  delete: <T>(path: string, signal?: AbortSignal) => request<T>(path, { method: 'DELETE', signal }),

  /**
   * Завантаження файлу.
   * ⚠️ Content-Type тут НЕ виставляємо руками: браузер має додати його сам
   * разом із boundary (multipart/form-data; boundary=----WebKit…).
   * Якщо виставити вручну — boundary загубиться і сервер не розбере тіло.
   * Це справді часта й дуже неочевидна помилка.
   */
  upload: async (file: File, signal?: AbortSignal): Promise<{ photoPath: string; url: string }> => {
    const formData = new FormData();
    formData.append('file', file);

    const response = await fetch('/api/uploads/photo', {
      method: 'POST',
      body: formData,
      credentials: 'include',
      signal,
    });

    const payload = (await response.json().catch(() => null)) as
      | { photoPath: string; url: string; error?: string; message?: string }
      | null;

    if (!response.ok) {
      throw new ApiError(
        response.status,
        payload?.error ?? 'UPLOAD_FAILED',
        payload?.message ?? 'Не вдалося завантажити фото',
      );
    }

    return payload as { photoPath: string; url: string };
  },
};
