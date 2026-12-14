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

  get isConflict(): boolean {
    return this.status === 409;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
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

    // The auth token lives in an httpOnly cookie.
    credentials: 'include',

    signal,
  });

  // 204 has no body, so .json() would throw.
  if (response.status === 204) return undefined as T;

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

  /** No manual Content-Type: the browser must add the multipart boundary itself. */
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
