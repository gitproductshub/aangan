import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from './api';

const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('api(): one key per change, one more try when the network drops (CLAUDE.md section 21 point 6)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('a change carries an Idempotency-Key; a read does not', async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok({}));
    vi.stubGlobal('fetch', fetchMock);
    await api('/account/profile', { method: 'POST', body: { fullName: 'A' } });
    await api('/account/profile');
    const [, post] = fetchMock.mock.calls[0] as [string, RequestInit];
    const [, get] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect((post.headers as Record<string, string>)['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
    expect((get.headers as Record<string, string>)['Idempotency-Key']).toBeUndefined();
  });

  it('after a dropped network the account change is sent once more with the SAME key', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(ok({ done: true }));
    vi.stubGlobal('fetch', fetchMock);
    const res = await api<{ done: boolean }>('/account/data-request', { method: 'POST' });
    expect(res).toEqual({ ok: true, data: { done: true } });
    const keys = fetchMock.mock.calls.map(([, init]) => (init as RequestInit & { headers: Record<string, string> }).headers['Idempotency-Key']);
    expect(keys[0]).toBe(keys[1]);
  });

  it('a login step is never sent twice', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);
    const res = await api('/otp/email/send', { method: 'POST', body: {} });
    expect(res).toEqual({ ok: false, status: 0, error: { code: 'NETWORK' } });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('closed for everybody just now (Phase 10.6): said for a change somebody tapped, not for a read or what the screen sends itself', async () => {
    const said: unknown[] = [];
    const hear = (e: Event) => said.push((e as CustomEvent).detail);
    window.addEventListener('aangan:closed-now', hear);
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => Promise.resolve(ok({ statusCode: 403, code: 'READ_ONLY' }, 403))));
    await api('/my-listings');
    await api('/news/seen', { method: 'POST' });
    expect(said).toEqual([]);
    await api('/account/profile', { method: 'POST', body: {} });
    expect(said).toEqual(['READ_ONLY']);
    window.removeEventListener('aangan:closed-now', hear);
  });
});
