import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { longIdle, personActive } from './activity';
import { api } from './api';

describe('a person is using the screen, or the screen asks by itself (V5-24, 30-minute lock)', () => {
  // One clock for all tests here: it only goes forward, like a real one.
  beforeAll(() => vi.useFakeTimers({ toFake: ['Date'] }));
  afterAll(() => vi.useRealTimers());
  afterEach(() => vi.unstubAllGlobals());
  const wait = (ms: number) => vi.setSystemTime(Date.now() + ms);

  it.each(['pointerdown', 'keydown', 'input', 'wheel', 'touchmove'])('%s = active for one minute', (name) => {
    wait(61_000);
    expect(personActive()).toBe(false);
    document.body.dispatchEvent(new Event(name, { bubbles: true }));
    expect(personActive()).toBe(true);
    wait(59_000);
    expect(personActive()).toBe(true);
    wait(2_000);
    expect(personActive()).toBe(false);
  });

  it('coming back to the page = active', () => {
    wait(61_000);
    window.dispatchEvent(new Event('focus'));
    expect(personActive()).toBe(true);
  });

  it('30 minutes nothing = time to ask the server whether to lock (Phase 2.9)', () => {
    window.dispatchEvent(new Event('focus'));
    wait(29 * 60_000);
    expect(longIdle()).toBe(false);
    wait(60_000);
    expect(longIdle()).toBe(true);
    document.body.dispatchEvent(new Event('keydown', { bubbles: true }));
    expect(longIdle()).toBe(false);
  });

  it('a request while nobody is there is marked, so the server does not count it as use', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response('{}'));
    vi.stubGlobal('fetch', fetchMock);
    const mark = () => ((fetchMock.mock.lastCall as [string, RequestInit])[1].headers as Record<string, string>)['X-Aangan-Background'];
    window.dispatchEvent(new Event('focus'));
    await api('/auth/session');
    expect(mark()).toBeUndefined();
    wait(61_000);
    await api('/auth/session');
    expect(mark()).toBe('1');
  });
});
