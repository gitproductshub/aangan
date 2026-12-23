import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithPrefs, replace } from '../../test-utils';
import { LockScreen } from '../lock/LockScreen';
import { TwoFactorSettings } from '../app/TwoFactorSettings';
import { TwoFactorCard } from './TwoFactorCard';

type Call = { url: string; body?: { code?: string } };
function serve(answers: Record<string, () => Response>) {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const u = String(url);
    calls.push({ url: u, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    for (const [end, make] of Object.entries(answers)) if (u.endsWith(end)) return make();
    return new Response(null, { status: 204 });
  });
  return calls;
}
/** A made-up authenticator key for the screens (not a real secret). */
const KEY = 'ABCD'.repeat(8);
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });

describe('Authenticator step of login (Phase 1.10)', () => {
  beforeEach(() => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    replace.mockClear();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('setup: shows the QR and the key; the 6th digit sends the code and opens the panel', async () => {
    const calls = serve({
      '/auth/2fa': () => json({ step: 'setup', secret: KEY, qrSvg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>' }),
      '/auth/2fa/complete': () => json({ id: 'u1' }),
    });
    renderWithPrefs(<TwoFactorCard first="setup" onBack={vi.fn()} />);
    expect(await screen.findByAltText('QR code for your authenticator app')).toBeTruthy();
    expect(screen.getByText(Array(8).fill('ABCD').join(' '))).toBeTruthy();
    // Only digits can be typed.
    fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '12ab34 56' } });
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/app'));
    expect(calls.find((c) => c.url.endsWith('/auth/2fa/complete'))?.body).toEqual({ code: '123456' });
  });

  it('verify: a wrong code shows one line and empties the box; no QR', async () => {
    serve({
      '/auth/2fa': () => json({ step: 'verify' }),
      '/auth/2fa/complete': () => json({ refused: true, statusCode: 400, code: 'TWO_FACTOR_WRONG' }),
    });
    renderWithPrefs(<TwoFactorCard first="verify" onBack={vi.fn()} />);
    const box = (await screen.findByLabelText('6-digit code')) as HTMLInputElement;
    expect(screen.queryByAltText('QR code for your authenticator app')).toBeNull();
    fireEvent.change(box, { target: { value: '000000' } });
    expect((await screen.findByRole('alert')).textContent).toBe('Wrong code. Use the new code.');
    await waitFor(() => expect(box.value).toBe(''));
  });

  it('after 10 minutes the card goes back to login by itself and forgets the half-done login (owner 17 Dec)', async () => {
    const calls = serve({ '/auth/2fa': () => json({ step: 'verify' }) });
    const onBack = vi.fn();
    vi.useFakeTimers({ toFake: ['setTimeout', 'Date'], shouldAdvanceTime: true });
    try {
      renderWithPrefs(<TwoFactorCard first="verify" onBack={onBack} />);
      await screen.findByLabelText('6-digit code');
      vi.advanceTimersByTime(9 * 60_000);
      expect(onBack).not.toHaveBeenCalled();
      vi.advanceTimersByTime(61_000);
    } finally {
      vi.useRealTimers();
    }
    await waitFor(() => expect(onBack).toHaveBeenCalledTimes(1));
    expect(calls.some((c) => c.url.endsWith('/auth/2fa/cancel'))).toBe(true);
  });

  it('Cancel and browser Back ask first ("No, stay" keeps the card); "Yes, stop" forgets the half-done login', async () => {
    const back = vi.fn();
    const calls = serve({ '/auth/2fa': () => json({ step: 'verify' }) });
    renderWithPrefs(<TwoFactorCard first="verify" onBack={back} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('alertdialog', { name: 'Stop logging in?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'No, stay' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(back).not.toHaveBeenCalled();
    expect(calls.some((c) => c.url.endsWith('/auth/2fa/cancel'))).toBe(false);
    // browser / Android Back
    window.dispatchEvent(new PopStateEvent('popstate', { state: { aanganTwoFactor: 1 } }));
    fireEvent.click(await screen.findByRole('button', { name: 'Yes, stop' }));
    await waitFor(() => expect(back).toHaveBeenCalled());
    expect(calls.some((c) => c.url.endsWith('/auth/2fa/cancel'))).toBe(true);
    cleanup();
    const back2 = vi.fn();
    vi.restoreAllMocks();
    serve({ '/auth/2fa': () => json({ step: null }) });
    renderWithPrefs(<TwoFactorCard first="verify" onBack={back2} />);
    await waitFor(() => expect(back2).toHaveBeenCalled());
  });
});

describe('Settings > Two-step login', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('turn on: QR + first code; turn off: needs a code; forced = no button', async () => {
    const calls = serve({
      '/account/2fa/start': () => json({ secret: KEY, qrSvg: '<svg></svg>', pending: 'pend' }),
    });
    const changed = vi.fn();
    renderWithPrefs(<TwoFactorSettings enabled={false} forced={false} onChanged={changed} />);
    fireEvent.click(screen.getByRole('button', { name: 'Turn on' }));
    expect(await screen.findByAltText('QR code for your authenticator app')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '654321' } });
    await waitFor(() => expect(changed).toHaveBeenCalled());
    expect(calls.find((c) => c.url.endsWith('/account/2fa/enable'))?.body).toEqual({ pending: 'pend', code: '654321' });
    cleanup();

    renderWithPrefs(<TwoFactorSettings enabled forced={false} onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Turn off' }));
    expect(screen.getByText(/Type a code from your app to turn it off/)).toBeTruthy();
    cleanup();

    renderWithPrefs(<TwoFactorSettings enabled forced onChanged={vi.fn()} />);
    expect(screen.getByText('Always on for your account.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Turn off' })).toBeNull();
  });
});

describe('"Aap nahi the?" page', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('locks only after the button; the token leaves the address bar', async () => {
    window.history.replaceState(null, '', '/lock?t=sometoken123');
    const calls = serve({});
    renderWithPrefs(<LockScreen />);
    await waitFor(() => expect(window.location.search).toBe(''));
    expect(calls).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Yes, lock my account' }));
    expect(await screen.findByText('Your account is locked. Contact Aangan.')).toBeTruthy();
    expect(calls[0]?.url.endsWith('/auth/lock')).toBe(true);
  });

  it('a page opened without a token cannot lock', () => {
    window.history.replaceState(null, '', '/lock');
    renderWithPrefs(<LockScreen />);
    expect((screen.getByRole('button', { name: 'Yes, lock my account' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
