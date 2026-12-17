import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithPrefs } from '../test-utils';
import { Captcha } from './Captcha';
import { usePreferences } from './PreferencesProvider';

/** Language / theme buttons for the test (the real header switches call the same functions). */
function LookSwitch() {
  const { setTheme, setLocale } = usePreferences();
  return (
    <>
      <button type="button" onClick={() => setTheme('dark')}>dark</button>
      <button type="button" onClick={() => setLocale('hi')}>hindi</button>
    </>
  );
}

function fakeTurnstile() {
  // A new answer every call (a Response body can be read once).
  vi.spyOn(globalThis, 'fetch').mockImplementation(
    async () => new Response(JSON.stringify({ provider: 'turnstile', siteKey: 'site-key' }), { status: 200 }),
  );
  const renders: Record<string, unknown>[] = [];
  const reset = vi.fn();
  const remove = vi.fn();
  window.turnstile = {
    render: (_el, o) => {
      renders.push(o);
      return `w${renders.length}`;
    },
    reset,
    remove,
  };
  const append = document.head.appendChild.bind(document.head);
  vi.spyOn(document.head, 'appendChild').mockImplementation((node) => {
    const out = append(node);
    queueMicrotask(() => (node as HTMLScriptElement).onload?.(new Event('load')));
    return out;
  });
  const last = () => renders[renders.length - 1] as Record<string, (token?: string) => void>;
  return { renders, reset, remove, last };
}

describe('Captcha (owner rule 15 Dec: always visible, "Check again")', () => {
  beforeEach(() => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('when the check does not load: error line + "Check again" starts a new check', async () => {
    let tries = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      tries += 1;
      return tries === 1
        ? new Response('{}', { status: 503 })
        : new Response(JSON.stringify({ provider: 'off', siteKey: null }), { status: 200 });
    });
    const onToken = vi.fn();
    renderWithPrefs(<Captcha onToken={onToken} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Check again' }));
    await waitFor(() => expect(onToken).toHaveBeenLastCalledWith(''));
    expect(screen.queryByRole('button', { name: 'Check again' })).toBeNull();
    expect(tries).toBe(2);
  });

  it('Turnstile: expired token resets the box by itself; a failed check shows "Check again"', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ provider: 'turnstile', siteKey: 'site-key' }), { status: 200 }),
    );
    let options: Record<string, (token?: string) => void> = {};
    let size: unknown;
    const reset = vi.fn();
    window.turnstile = {
      render: (_el, o) => {
        options = o as typeof options;
        size = o.size;
        return 'w1';
      },
      reset,
      remove: vi.fn(),
    };
    // The script tag "loads" at once.
    const append = document.head.appendChild.bind(document.head);
    vi.spyOn(document.head, 'appendChild').mockImplementation((node) => {
      const out = append(node);
      queueMicrotask(() => (node as HTMLScriptElement).onload?.(new Event('load')));
      return out;
    });
    const onToken = vi.fn();
    renderWithPrefs(<Captcha onToken={onToken} />);
    await waitFor(() => expect(options.callback).toBeTypeOf('function'));
    // Always Turnstile's full-width "flexible" box (owner, 17 Dec), scaled down on narrow phones, never "compact".
    expect(size).toBe('flexible');
    options.callback?.('token-1');
    expect(onToken).toHaveBeenLastCalledWith('token-1');
    options['expired-callback']?.();
    expect(onToken).toHaveBeenLastCalledWith(null);
    expect(reset).toHaveBeenCalledWith('w1');
    options['error-callback']?.();
    expect(await screen.findByRole('button', { name: 'Check again' })).toBeTruthy();
  });

  it('language / theme switch after the tick keeps the token (no second tick); the new look comes at the next check', async () => {
    const t = fakeTurnstile();
    const onToken = vi.fn();
    renderWithPrefs(
      <>
        <LookSwitch />
        <Captcha onToken={onToken} />
      </>,
    );
    await waitFor(() => expect(t.renders).toHaveLength(1));
    expect(t.renders[0]?.theme).toBe('light');
    t.last().callback?.('token-1');
    fireEvent.click(screen.getByRole('button', { name: 'dark' }));
    fireEvent.click(screen.getByRole('button', { name: 'hindi' }));
    await new Promise((r) => setTimeout(r, 20));
    expect(t.renders).toHaveLength(1);
    expect(t.remove).not.toHaveBeenCalled();
    expect(onToken).toHaveBeenLastCalledWith('token-1');
    // The token gets old: the fresh check is drawn in the new (dark) look.
    t.last()['expired-callback']?.();
    await waitFor(() => expect(t.renders).toHaveLength(2));
    expect(t.renders[1]?.theme).toBe('dark');
    expect(t.reset).not.toHaveBeenCalled();
  });

  it('theme switch before the tick draws the box again in the new look', async () => {
    const t = fakeTurnstile();
    renderWithPrefs(
      <>
        <LookSwitch />
        <Captcha onToken={vi.fn()} />
      </>,
    );
    await waitFor(() => expect(t.renders).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: 'dark' }));
    await waitFor(() => expect(t.renders).toHaveLength(2));
    expect(t.renders[1]?.theme).toBe('dark');
  });
});
