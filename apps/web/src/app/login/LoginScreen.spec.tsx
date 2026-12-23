import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCALES } from '../../i18n/config';
import { MESSAGES } from '../../i18n/messages';
import { loginErrorText } from '../../lib/login-errors';
import { renderWithPrefs, replace } from '../../test-utils';
import { policyVersionText } from '../../lib/policy';
import { LoginScreen } from './LoginScreen';

/** The button once the security check said Success (Send OTP / Google stay off until then, owner 17 Dec). */
async function enabled(name: string): Promise<HTMLButtonElement> {
  const button = screen.getByRole('button', { name }) as HTMLButtonElement;
  await waitFor(() => expect(button.disabled).toBe(false));
  return button;
}

const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status });

describe('login texts are the locked texts (Panel-UI-LOCKED.dc.html)', () => {
  const html = readFileSync(path.join(__dirname, '../../../../../design-reference/Panel-UI-LOCKED.dc.html'), 'utf8');
  const lines = html.split('\n');
  const start = lines.findIndex((l) => l.startsWith('const T = {'));
  const end = lines.indexOf('};', start);
  const T = new Function(`return ${lines.slice(start, end + 1).join('\n').replace('const T = ', '').replace(/;\s*$/, '')}`)();
  const lockedKeys = ['backSite', 'welcome', 'loginSub', 'google', 'orEmail', 'email', 'remember', 'rememberSub', 'sendOtp',
    'newAcc', 'register', 'lgPre', 'cTerms', 'lgAnd', 'cPriv', 'lgPost', 'brandTitle', 'brandSub', 'features',
    'termsTitle', 'privTitle', 'pClose'] as const;

  it.each(LOCALES)('%s', (locale) => {
    for (const key of lockedKeys) expect(MESSAGES[locale].login[key]).toEqual(T[locale][key]);
    // The locked text, only its date as 12/12/2026 (owner rule 22/12/2026).
    expect(policyVersionText(MESSAGES[locale], { number: 2, publishedOn: '2026-12-12' })).toBe(T[locale].pVer.replace(/12 \S+ 2026/, '12/12/2026'));
    expect(MESSAGES[locale].otp.enterCode).toBe(T[locale].enterCode);
    expect(MESSAGES[locale].otp.verify).toBe(T[locale].verify);
    expect(MESSAGES[locale].otp.codeSentTo).toBe(T[locale].codeSentTo);
    expect(MESSAGES[locale].session.logout).toBe(T[locale].logout);
  });
});

describe('loginErrorText', () => {
  const fail = (code: string) => ({ ok: false as const, status: 403, error: { code } });
  it('explains account answers, and falls back to the OTP answers', () => {
    const en = MESSAGES.en;
    expect(loginErrorText(en, fail('ACCOUNT_NOT_FOUND'))).toBe(en.login.noAccount);
    expect(loginErrorText(en, fail('ACCOUNT_CLOSED'))).toBe(en.login.closed);
    expect(loginErrorText(en, fail('TWO_FACTOR_WRONG'))).toBe(en.twoFactor.wrong);
    expect(loginErrorText(en, fail('LOGIN_METHOD_OFF'))).toBe(en.login.methodOff);
    expect(loginErrorText(en, fail('GOOGLE_CANCELLED'))).toBe(en.login.googleCancelled);
    expect(loginErrorText(en, fail('GOOGLE_FAILED'))).toBe(en.login.googleFailed);
    expect(loginErrorText(en, fail('GOOGLE_EMAIL_NOT_VERIFIED'))).toBe(en.login.googleNotVerified);
    expect(loginErrorText(en, fail('GOOGLE_ACCOUNT_MISMATCH'))).toBe(en.login.googleMismatch);
    expect(loginErrorText(MESSAGES.hi, { ok: false, status: 400, error: { code: 'OTP_WRONG', attemptsLeft: 2 } })).toContain('2');
  });

  it('rate limit (429): clear words with the wait, in all three languages', () => {
    const limited = { ok: false as const, status: 429, error: { code: 'TOO_MANY_REQUESTS', retryAfterSeconds: 42 } };
    expect(loginErrorText(MESSAGES.en, limited)).toBe('Too many tries. Wait 42 seconds.');
    for (const locale of LOCALES) expect(loginErrorText(MESSAGES[locale], limited)).toContain('42');
  });
});

describe('LoginScreen', () => {
  let calls: { url: string; body?: unknown; headers?: unknown }[];
  beforeEach(() => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    calls = [];
    replace.mockClear();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });
  const server = (
    login: () => Response,
    options = { method: 'email', email: true, phone: false },
    resendAfterSeconds = 30,
    captcha: { provider: string; siteKey: string | null } = { provider: 'off', siteKey: null },
    send = () => json({ resendAfterSeconds, expiresInSeconds: 300 }),
    member: { id: string } | null = null,
  ) =>
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      calls.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : undefined, headers: init?.headers });
      if (String(url).endsWith('/captcha/config')) return json(captcha);
      if (String(url).endsWith('/auth/login-options')) return json(options);
      if (String(url).endsWith('/auth/session')) return json({ member });
      if (String(url).endsWith('/otp/email/send')) return send();
      return login();
    });

  it('already logged in: the panel opens, never the login card (owner, 23/12/2026)', async () => {
    server(() => json({}), undefined, undefined, undefined, undefined, { id: '1' });
    renderWithPrefs(<LoginScreen />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/app'));
  });

  it('half-done login (?step=2fa): the authenticator card from the first moment, never the login card before it', () => {
    server(() => json({ step: 'verify' }));
    window.history.replaceState({ __NA: true }, '', '/login?step=2fa');
    renderWithPrefs(<LoginScreen halfDone />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Two-step check');
    expect(window.location.search).toBe('');
    // Next.js's own note stays: without it the next step back loads the page again.
    expect(window.history.state).toMatchObject({ __NA: true });
  });

  it('one card; Remember me ticks only from its box (not the text)', async () => {
    server(() => json({}));
    renderWithPrefs(<LoginScreen />);
    const card = screen.getByRole('heading', { level: 1 }).closest('form');
    expect(card).not.toBeNull();
    for (const text of ['Continue with Google', 'Send OTP', 'Create account']) {
      expect(card?.textContent).toContain(text);
    }
    expect(screen.getByRole('link', { name: 'Create account' }).getAttribute('href')).toBe('/register');
    const remember = screen.getByRole('checkbox', { name: 'Remember me' });
    fireEvent.click(screen.getByText('Remember me', { selector: 'span' }));
    expect(remember.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(remember);
    expect(remember.getAttribute('aria-checked')).toBe('true');
  });

  it('login method "phone only" (V5-27): Google is hidden', async () => {
    server(() => json({}), { method: 'phone', email: false, phone: true });
    renderWithPrefs(<LoginScreen />);
    await waitFor(() => expect(screen.queryByText('Continue with Google')).toBeNull());
    expect(calls.some((c) => c.url.endsWith('/auth/login-options'))).toBe(true);
  });

  it('email -> Send OTP -> code -> logged in with Remember me -> /app', async () => {
    server(() => json({ id: '1', fullName: 'Ramesh Patel', role: 'BROKER', status: 'ACTIVE', sessionKind: 'remembered' }));
    renderWithPrefs(<LoginScreen />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Welcome back');
    const remember = screen.getByRole('checkbox', { name: 'Remember me' });
    expect(remember.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(remember);
    expect(remember.getAttribute('aria-checked')).toBe('true');

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: ' ramesh@example.com ' } });
    fireEvent.click(await enabled('Send OTP'));
    const code = await screen.findByLabelText('Enter the 6-digit code');
    // The 6th digit verifies by itself (V5-28): no Verify tap, and Enter afterwards sends nothing more.
    fireEvent.change(code, { target: { value: '12a3456' } });
    expect((code as HTMLInputElement).value).toBe('123456');
    expect(screen.getByRole('button', { name: 'Verify' }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByText('Verifying…')).toBeTruthy();
    fireEvent.submit(code.closest('form') as HTMLFormElement);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/app'));
    expect(calls.filter((c) => c.url.endsWith('/auth/login/email'))).toHaveLength(1);

    const send = calls.find((c) => c.url.endsWith('/otp/email/send'));
    expect(send?.body).toEqual({ email: 'ramesh@example.com', purpose: 'login', locale: 'en', captchaToken: '' });
    const login = calls.find((c) => c.url.endsWith('/auth/login/email'));
    expect(login?.body).toEqual({ email: 'ramesh@example.com', code: '123456', rememberMe: true });
  });

  it('no account: says so in simple words and stays on the login screen', async () => {
    // The website's answer style (owner 16 Dec): a normal refusal comes as 200 + refused (no red console line).
    server(() => json({ statusCode: 404, code: 'ACCOUNT_NOT_FOUND', refused: true }));
    renderWithPrefs(<LoginScreen />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'new@example.com' } });
    fireEvent.click(await enabled('Send OTP'));
    fireEvent.change(await screen.findByLabelText('Enter the 6-digit code'), { target: { value: '123456' } });
    expect((await screen.findByRole('alert')).textContent).toBe(MESSAGES.en.login.noAccount);
    expect(replace).not.toHaveBeenCalled();
    // "Create account" next to the message opens Registration (the email comes verified from the server's ticket).
    // Shown once (owner 16 Dec): the card's own "New to Aangan? Create account" row hides meanwhile.
    expect(screen.getAllByRole('link', { name: 'Create account' })).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Create account' }).getAttribute('href')).toBe('/register');
    expect(calls.find((c) => c.url.endsWith('/auth/login/email'))?.headers).toMatchObject({ 'X-Aangan-Answer': 'soft' });
  });

  it('after Send OTP the email is locked; only "Change email" opens it; only another email can get a new code (owner 22 + 23/12/2026)', async () => {
    server(() => json({ statusCode: 404, code: 'ACCOUNT_NOT_FOUND', refused: true }));
    renderWithPrefs(<LoginScreen />);
    const email = screen.getByLabelText('Email') as HTMLInputElement;
    fireEvent.change(email, { target: { value: 'rames@example.com' } });
    expect(screen.queryByRole('button', { name: 'Change email' })).toBeNull();
    fireEvent.click(await enabled('Send OTP'));
    // Locked at once, also while the code is still being sent.
    expect(email.disabled).toBe(true);
    const code = await screen.findByLabelText('Enter the 6-digit code');
    expect(email.disabled).toBe(true);
    await waitFor(() => expect(document.activeElement).toBe(code));
    // Still locked with "No account"; the email proven for Registration is forgotten with the change.
    fireEvent.change(code, { target: { value: '123456' } });
    await screen.findByRole('alert');
    expect(email.disabled).toBe(true);
    await waitFor(() => expect((screen.getByRole('button', { name: 'Change email' }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'Change email' }));
    expect(email.disabled).toBe(false);
    expect(email.value).toBe('rames@example.com');
    await waitFor(() => expect(document.activeElement).toBe(email));
    expect(screen.queryByRole('button', { name: 'Change email' })).toBeNull();
    expect(calls.some((c) => c.url.endsWith('/auth/register/forget'))).toBe(false);
    fireEvent.change(email, { target: { value: 'ramesh@example.com' } });
    expect(screen.queryByLabelText('Enter the 6-digit code')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(calls.some((c) => c.url.endsWith('/auth/register/forget'))).toBe(true);
    fireEvent.click(await enabled('Send OTP'));
    await waitFor(() => expect(calls.filter((c) => c.url.endsWith('/otp/email/send')).at(-1)?.body).toMatchObject({ email: 'ramesh@example.com' }));
  });

  it('Change email without a change sends no second code: Send OTP stays off, leaving the field locks it, the first code works', async () => {
    server(() => json({}));
    renderWithPrefs(<LoginScreen />);
    const email = screen.getByLabelText('Email') as HTMLInputElement;
    fireEvent.change(email, { target: { value: 'ramesh@gmail.com' } });
    fireEvent.click(await enabled('Send OTP'));
    await screen.findByLabelText('Enter the 6-digit code');
    await waitFor(() => expect((screen.getByRole('button', { name: 'Change email' }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'Change email' }));
    const off = () => (screen.getByRole('button', { name: 'Send OTP' }) as HTMLButtonElement).disabled;
    expect(off()).toBe(true);
    // Same inbox written differently (capitals, Gmail dots) is still the same email.
    fireEvent.change(email, { target: { value: 'Ra.Mesh@gmail.com' } });
    expect(off()).toBe(true);
    fireEvent.submit(email.closest('form')!);
    // Really another email: Send OTP on, code box away; back to the first one: its code box is there again.
    fireEvent.change(email, { target: { value: 'ramesh2@gmail.com' } });
    await enabled('Send OTP');
    expect(screen.queryByLabelText('Enter the 6-digit code')).toBeNull();
    fireEvent.change(email, { target: { value: 'ramesh@gmail.com' } });
    expect(off()).toBe(true);
    fireEvent.blur(email);
    expect(email.disabled).toBe(true);
    expect(screen.getByRole('button', { name: /^Resend in/ })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Enter the 6-digit code'), { target: { value: '123456' } });
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/app'));
    expect(calls.filter((c) => c.url.endsWith('/otp/email/send'))).toHaveLength(1);
  });

  it('the code could not be sent: the email opens again by itself', async () => {
    server(() => json({}), undefined, undefined, undefined, () => json({ statusCode: 503, code: 'EMAIL_UNAVAILABLE' }, 503));
    renderWithPrefs(<LoginScreen />);
    const email = screen.getByLabelText('Email') as HTMLInputElement;
    fireEvent.change(email, { target: { value: 'ramesh@example.com' } });
    fireEvent.click(await enabled('Send OTP'));
    await screen.findByRole('alert');
    expect(email.disabled).toBe(false);
    expect(screen.queryByRole('button', { name: 'Change email' })).toBeNull();
  });

  it('a card left with an email is cleared after 2 minutes without a tap or key (owner 16 Dec)', () => {
    server(() => json({}));
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    try {
      renderWithPrefs(<LoginScreen />);
      const email = screen.getByLabelText('Email') as HTMLInputElement;
      fireEvent.change(email, { target: { value: 'ramesh@example.com' } });
      act(() => vi.advanceTimersByTime(125_000));
      expect(email.value).toBe('');
    } finally {
      vi.useRealTimers();
    }
  });

  it('wrong code: message, box emptied, cursor back, Verify off until a new code; a pasted code verifies', async () => {
    let tries = 0;
    server(() => (++tries === 1 ? json({ statusCode: 400, code: 'OTP_WRONG', attemptsLeft: 4 }, 400) : json({})));
    renderWithPrefs(<LoginScreen />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ramesh@example.com' } });
    fireEvent.click(await enabled('Send OTP'));
    const code = (await screen.findByLabelText('Enter the 6-digit code')) as HTMLInputElement;
    expect(code.autocomplete).toBe('one-time-code');
    expect(code.inputMode).toBe('numeric');
    expect((screen.getByRole('button', { name: 'Verify' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(code, { target: { value: '111111' } });
    expect((await screen.findByRole('alert')).textContent).toBe('Wrong code. 4 tries left.');
    expect(code.value).toBe('');
    expect(document.activeElement).toBe(code);
    expect((screen.getByRole('button', { name: 'Verify' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(code, { target: { value: 'Code: 123 456' } });
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/app'));
    const sent = calls.filter((c) => c.url.endsWith('/auth/login/email')).map((c) => (c.body as { code: string }).code);
    expect(sent).toEqual(['111111', '123456']);
  });

  it('expired code: the box is emptied and "Resend" works after the wait', async () => {
    server(() => json({ statusCode: 400, code: 'OTP_EXPIRED' }, 400), undefined, 1);
    renderWithPrefs(<LoginScreen />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ramesh@example.com' } });
    fireEvent.click(await enabled('Send OTP'));
    const code = await screen.findByLabelText('Enter the 6-digit code');
    const waiting = screen.getByRole('button', { name: 'Resend in 1s' }) as HTMLButtonElement;
    expect(waiting.disabled).toBe(true);
    fireEvent.change(code, { target: { value: '123456' } });
    expect((await screen.findByRole('alert')).textContent).toBe(MESSAGES.en.otp.expired);
    expect((code as HTMLInputElement).value).toBe('');
    const resend = (await screen.findByRole('button', { name: 'Resend' }, { timeout: 3000 })) as HTMLButtonElement;
    expect(resend.disabled).toBe(false);
    fireEvent.click(resend);
    await waitFor(() => expect(calls.filter((c) => c.url.endsWith('/otp/email/send'))).toHaveLength(2));
  });

  it('Send OTP and Google stay off (light) until the security check says Success, and again after it expires', async () => {
    let options: Record<string, (token?: string) => void> = {};
    window.turnstile = {
      render: (_el, o) => {
        options = o as typeof options;
        return 'w1';
      },
      reset: vi.fn(),
      remove: vi.fn(),
    };
    const append = document.head.appendChild.bind(document.head);
    vi.spyOn(document.head, 'appendChild').mockImplementation((node) => {
      const out = append(node);
      queueMicrotask(() => (node as HTMLScriptElement).onload?.(new Event('load')));
      return out;
    });
    server(() => json({}), undefined, 30, { provider: 'turnstile', siteKey: 'site-key' });
    renderWithPrefs(<LoginScreen />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ramesh@example.com' } });
    const send = screen.getByRole('button', { name: 'Send OTP' }) as HTMLButtonElement;
    const google = screen.getByRole('button', { name: 'Continue with Google' }) as HTMLButtonElement;
    await waitFor(() => expect(options.callback).toBeTypeOf('function'));
    expect(send.disabled).toBe(true);
    expect(google.disabled).toBe(true);
    act(() => options.callback?.('token-1'));
    expect(send.disabled).toBe(false);
    expect(google.disabled).toBe(false);
    act(() => options['expired-callback']?.());
    expect(send.disabled).toBe(true);
    expect(google.disabled).toBe(true);
    delete window.turnstile;
  });

  it('Send OTP stays off until the email is right; a wrong email gets a hint under the field (V5-28)', async () => {
    server(() => json({}));
    renderWithPrefs(<LoginScreen />);
    const input = screen.getByLabelText('Email');
    const send = screen.getByRole('button', { name: 'Send OTP' }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.change(input, { target: { value: 'ramesh@gmail' } });
    expect(send.disabled).toBe(true);
    // No hint while still typing, only after leaving the field; never the big red box.
    expect(screen.queryByText(MESSAGES.en.otp.emailInvalid)).toBeNull();
    fireEvent.blur(input);
    expect(screen.getByText(MESSAGES.en.otp.emailInvalid).id).toBe('email-hint');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    fireEvent.click(send);
    expect(calls.some((c) => c.url.endsWith('/otp/email/send'))).toBe(false);
    fireEvent.change(input, { target: { value: '  Ramesh@Example.in ' } });
    await waitFor(() => expect(send.disabled).toBe(false));
    expect(screen.queryByText(MESSAGES.en.otp.emailInvalid)).toBeNull();
    expect((input as HTMLInputElement).maxLength).toBe(254);
  });

  it('Continue with Google (Phase 1.6): security check + Remember me + language go to the server, then Google opens', async () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, href: 'http://localhost/login', assign });
    server(() => json({ url: 'https://accounts.google.com/o/oauth2/v2/auth?x=1' }));
    renderWithPrefs(<LoginScreen />, { locale: 'gu' });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(await enabled(MESSAGES.gu.login.google));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://accounts.google.com/o/oauth2/v2/auth?x=1'));
    expect(calls.find((c) => c.url.endsWith('/auth/google/start'))?.body).toEqual({ captchaToken: '', rememberMe: true, locale: 'gu' });
    vi.unstubAllGlobals();
  });

  it('back from Google without login: the reason is shown once and removed from the address', async () => {
    window.history.replaceState(null, '', '/login?google=GOOGLE_CANCELLED');
    server(() => json({}));
    renderWithPrefs(<LoginScreen />);
    expect((await screen.findByRole('alert')).textContent).toBe(MESSAGES.en.login.googleCancelled);
    expect(window.location.search).toBe('');
    cleanup();
    window.history.replaceState(null, '', '/login?google=ACCOUNT_NOT_FOUND');
    renderWithPrefs(<LoginScreen />);
    expect(await screen.findByText(MESSAGES.en.login.noAccount)).toBeTruthy();
    window.history.replaceState(null, '', '/login');
  });

  it('opens and closes the Terms and Privacy text (locked dialog); a text that did not load can be tried again', async () => {
    server(() => json({}));
    const rest = vi.mocked(globalThis.fetch).getMockImplementation() as typeof fetch;
    let up = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      if (!String(url).includes('/policy?locale=en')) return rest(url, init);
      return up ? json({ number: 3, version: 'v3', publishedOn: '2026-12-23', terms: [], privacy: [{ heading: 'Who we are', points: ['Aangan, Junagadh'] }] }) : json({}, 503);
    });
    renderWithPrefs(<LoginScreen />, { locale: 'en' });
    fireEvent.click(screen.getByRole('button', { name: 'Privacy Policy' }));
    const dialog = screen.getByRole('dialog', { name: 'Privacy Policy' });
    const again = await screen.findByRole('button', { name: 'Try again' });
    up = true;
    fireEvent.click(again);
    await waitFor(() => expect(dialog.textContent).toContain('1. Who we are'));
    expect(dialog.textContent).toContain('Version 3 · 23/12/2026');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
