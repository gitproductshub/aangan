import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/messages';
import { renderWithPrefs } from '../../test-utils';
import { otpErrorText } from '../../lib/otp-errors';
import { OtpTester } from './OtpTester';

const fail = (status: number, error: object) => ({ ok: false as const, status, error });

describe('otpErrorText (simple words, member language)', () => {
  const en = MESSAGES.en.otp;
  it('explains every server answer', () => {
    expect(otpErrorText(en, fail(400, { code: 'OTP_WRONG', attemptsLeft: 3 }))).toBe('Wrong code. 3 tries left.');
    expect(otpErrorText(en, fail(429, { code: 'OTP_TOO_SOON', retryAfterSeconds: 12 }))).toBe(
      'Please wait 12 seconds, then ask for a new code.',
    );
    expect(otpErrorText(en, fail(429, { code: 'OTP_LOCKED', retryAfterSeconds: 900 }))).toBe(
      'Too many wrong codes. Try again after 15 minutes.',
    );
    expect(otpErrorText(en, fail(429, { code: 'OTP_HOURLY_LIMIT', retryAfterSeconds: 61 }))).toContain('2 minutes');
    expect(otpErrorText(en, fail(400, { code: 'CAPTCHA_FAILED' }))).toBe(en.captcha);
    expect(otpErrorText(en, fail(0, { code: 'NETWORK' }))).toBe(en.network);
    expect(otpErrorText(en, fail(503, { code: 'SERVICE_UNAVAILABLE' }))).toBe(en.unavailable);
    expect(otpErrorText(MESSAGES.gu.otp, fail(400, { code: 'OTP_WRONG', attemptsLeft: 1 }))).toBe('ખોટો કોડ. 1 પ્રયત્ન બાકી.');
  });
});

describe('OtpTester', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('captcha off -> send -> enter code -> verified', async () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    const calls: { url: string; body?: unknown }[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      calls.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : undefined });
      const json = (b: object) => new Response(JSON.stringify(b), { status: 200 });
      if (String(url).endsWith('/captcha/config')) return json({ provider: 'off', siteKey: null });
      if (String(url).endsWith('/otp/email/send')) return json({ resendAfterSeconds: 30, expiresInSeconds: 300 });
      return json({ proof: 'p' });
    });
    renderWithPrefs(<OtpTester />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ramesh@example.com' } });
    const send = screen.getByRole('button', { name: 'Send OTP' }) as HTMLButtonElement;
    await waitFor(() => expect(send.disabled).toBe(false));
    fireEvent.click(send);
    const codeBox = await screen.findByLabelText('Enter the 6-digit code');
    fireEvent.change(codeBox, { target: { value: '12a3456' } });
    expect((codeBox as HTMLInputElement).value).toBe('123456');
    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    await screen.findByRole('button', { name: 'Email verified' });
    expect(calls.map((c) => c.url)).toEqual(['/api/v1/captcha/config', '/api/v1/otp/email/send', '/api/v1/captcha/config', '/api/v1/otp/email/verify']);
    expect(calls[1]?.body).toEqual({ email: 'ramesh@example.com', purpose: 'login', locale: 'en', captchaToken: '' });
    expect(calls[3]?.body).toEqual({ email: 'ramesh@example.com', purpose: 'login', code: '123456' });
  });

  it('shows a wrong email in simple words without calling the server', () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ provider: 'off', siteKey: null })));
    renderWithPrefs(<OtpTester />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ramesh' } });
    return waitFor(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Send OTP' }));
      expect(screen.getByRole('alert').textContent).toBe(MESSAGES.en.otp.emailInvalid);
    });
  });
});
