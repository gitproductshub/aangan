// The website talks only to its own address: /api/v1/* is forwarded to the API (one origin, first-party cookies).
export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; error: { code?: string; retryAfterSeconds?: number; attemptsLeft?: number } };

export async function api<T>(path: string, init: { method?: 'GET' | 'POST'; body?: unknown } = {}): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      method: init.method ?? 'GET',
      headers: init.body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      credentials: 'same-origin',
    });
  } catch {
    return { ok: false, status: 0, error: { code: 'NETWORK' } };
  }
  const data: unknown = await res.json().catch(() => ({}));
  if (res.ok) return { ok: true, data: data as T };
  return { ok: false, status: res.status, error: (data ?? {}) as { code?: string } };
}
