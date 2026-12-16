import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithPrefs } from '../test-utils';
import { Captcha } from './Captcha';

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
    // The test box has no width (narrower than Turnstile's 300px "flexible" box): the compact box is used.
    expect(size).toBe('compact');
    options.callback?.('token-1');
    expect(onToken).toHaveBeenLastCalledWith('token-1');
    options['expired-callback']?.();
    expect(onToken).toHaveBeenLastCalledWith(null);
    expect(reset).toHaveBeenCalledWith('w1');
    options['error-callback']?.();
    expect(await screen.findByRole('button', { name: 'Check again' })).toBeTruthy();
  });
});
