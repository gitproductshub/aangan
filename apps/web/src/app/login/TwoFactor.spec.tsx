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
const CODES = ['1234567890', '0987654321'];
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
      '/auth/2fa/complete': () => json({ id: 'u1', backupCodes: CODES }),
    });
    renderWithPrefs(<TwoFactorCard first="setup" onBack={vi.fn()} />);
    expect(await screen.findByAltText('QR code for your authenticator app')).toBeTruthy();
    expect(screen.getByText(Array(8).fill('ABCD').join(' '))).toBeTruthy();
    // Only digits can be typed.
    fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '12ab34 56' } });
    // Logged in, but the backup codes stand here first; Back changes nothing.
    expect(await screen.findByText('12345 67890')).toBeTruthy();
    window.dispatchEvent(new PopStateEvent('popstate', { state: { aanganTwoFactor: 1 } }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(replace).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'I have saved them' }));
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

  it('verify with a backup code: 10 digits, spaces are left out, sent at the 10th', async () => {
    const calls = serve({ '/auth/2fa': () => json({ step: 'verify' }), '/auth/2fa/complete': () => json({ id: 'u1' }) });
    renderWithPrefs(<TwoFactorCard first="verify" onBack={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Use a backup code' }));
    const box = screen.getByLabelText('10-digit backup code');
    fireEvent.change(box, { target: { value: '12345 6' } });
    expect(calls.some((c) => c.url.endsWith('/auth/2fa/complete'))).toBe(false);
    fireEvent.change(box, { target: { value: '12345 67890' } });
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/app'));
    expect(calls.find((c) => c.url.endsWith('/auth/2fa/complete'))?.body).toEqual({ code: '1234567890' });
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
      '/account/2fa/enable': () => json({ backupCodes: CODES }),
    });
    const changed = vi.fn();
    renderWithPrefs(<TwoFactorSettings enabled={false} forced={false} codesLeft={0} onChanged={changed} />);
    fireEvent.click(screen.getByRole('button', { name: 'Turn on' }));
    expect(await screen.findByAltText('QR code for your authenticator app')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '654321' } });
    await waitFor(() => expect(changed).toHaveBeenCalled());
    expect(calls.find((c) => c.url.endsWith('/account/2fa/enable'))?.body).toEqual({ pending: 'pend', code: '654321' });
    // The backup codes stay until "I have saved them".
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['12345 67890', '09876 54321']);
    fireEvent.click(screen.getByRole('button', { name: 'I have saved them' }));
    expect(screen.queryByText('12345 67890')).toBeNull();
    cleanup();

    renderWithPrefs(<TwoFactorSettings enabled forced={false} codesLeft={7} onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Turn off' }));
    expect(screen.getByText(/Type a code from your app to turn it off/)).toBeTruthy();
    cleanup();

    renderWithPrefs(<TwoFactorSettings enabled forced codesLeft={7} onChanged={vi.fn()} />);
    expect(screen.getByText('Always on for your account.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Turn off' })).toBeNull();
    // Always on, but a new phone and new backup codes are possible.
    expect(screen.getByText('Backup codes left: 7')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Change phone' })).toBeTruthy();
  });

  it('change phone: a backup code opens the new QR; new backup codes need the app code', async () => {
    const calls = serve({
      '/account/2fa/replace': () => json({ secret: KEY, qrSvg: '<svg></svg>', pending: 'new' }),
      '/account/2fa/enable': () => json({ backupCodes: CODES }),
    });
    renderWithPrefs(<TwoFactorSettings enabled forced codesLeft={7} onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'New backup codes' }));
    expect(screen.queryByRole('button', { name: 'Use a backup code' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Change phone' }));
    fireEvent.click(screen.getByRole('button', { name: 'Use a backup code' }));
    fireEvent.change(screen.getByLabelText('10-digit backup code'), { target: { value: '12345 67890' } });
    expect(await screen.findByAltText('QR code for your authenticator app')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '654321' } });
    expect(await screen.findByText('09876 54321')).toBeTruthy();
    expect(calls.map((c) => c.body)).toEqual([{ code: '1234567890' }, { pending: 'new', code: '654321' }]);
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
