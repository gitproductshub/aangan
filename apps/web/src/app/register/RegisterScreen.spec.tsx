import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCALES } from '../../i18n/config';
import { MESSAGES } from '../../i18n/messages';
import { renderWithPrefs, replace } from '../../test-utils';
import { RegisterScreen } from './RegisterScreen';

const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status });

describe('registration texts are the locked texts (Panel-UI-LOCKED.dc.html)', () => {
  const html = readFileSync(path.join(__dirname, '../../../../../design-reference/Panel-UI-LOCKED.dc.html'), 'utf8');
  const lines = html.split('\n');
  const start = lines.findIndex((l) => l.startsWith('const T = {'));
  const end = lines.indexOf('};', start);
  const T = new Function(`return ${lines.slice(start, end + 1).join('\n').replace('const T = ', '').replace(/;\s*$/, '')}`)();
  const lockedKeys = ['regTitle', 'regSub', 'haveAcc', 'backSite', 'cancelReg', 'stepN', 'rSteps', 'stHere', 'stDone', 'who',
    'whoSub', 'roles', 'cTitle', 'cSub', 'cTermsPre', 'cTerms', 'cTermsPost', 'cTermsSub', 'cPrivPre', 'cPriv', 'cPrivPost',
    'cPrivSub', 'cNeed', 'next', 'pAgree', 'detTitle', 'detSub', 'fRole', 'roleFixed', 'roleNote', 'fName', 'phName',
    'fPhone', 'phoneHelp', 'email', 'sendCode', 'fCity', 'phCity', 'mailOk', 'finish'] as const;

  it.each(LOCALES)('%s', (locale) => {
    for (const key of lockedKeys) expect(MESSAGES[locale].register[key], key).toEqual(T[locale][key]);
  });
});

describe('RegisterScreen', () => {
  let calls: { url: string; body?: Record<string, unknown> }[];
  beforeEach(() => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    window.scrollTo = vi.fn();
    calls = [];
    replace.mockClear();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });
  const server = (
    opts: {
      prefill?: string | null;
      register?: () => Response;
      check?: { emailTaken: boolean; emailReserved?: boolean; phoneTaken: boolean };
      checkDelay?: number;
      policy?: () => string;
      invite?: () => Response;
    } = {},
  ) =>
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const u = String(url);
      calls.push({ url: u, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (u.endsWith('/captcha/config')) return json({ provider: 'off', siteKey: null });
      if (u.includes('/policy?locale=')) return json({ number: 3, version: opts.policy?.() ?? 'v3', publishedOn: '2026-12-23', terms: [{ heading: 'Who we are', points: ['One'] }], privacy: [{ heading: 'Your data', points: ['Two'] }] });
      if (u.endsWith('/auth/invite')) return (opts.invite ?? (() => json({ code: 'INVITE_NOT_VALID' }, 404)))();
      if (u.endsWith('/auth/register/prefill')) return json({ email: opts.prefill ?? null });
      if (u.endsWith('/otp/email/send')) return json({ resendAfterSeconds: 30, expiresInSeconds: 300 });
      if (u.endsWith('/otp/email/verify')) return json({ proof: 'proof-123' });
      if (u.endsWith('/auth/register/check')) {
        if (opts.checkDelay) await new Promise((r) => setTimeout(r, opts.checkDelay));
        return json(opts.check ?? { emailTaken: false, phoneTaken: false });
      }
      if (u.endsWith('/auth/register')) return (opts.register ?? (() => json({ id: 'u1' }, 201)))();
      return json({}, 404);
    });

  const step1 = async (role = 'Broker') => {
    fireEvent.click(screen.getByRole('radio', { name: (n) => n.includes(role) }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Terms & Conditions' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Privacy Policy' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByRole('heading', { name: 'Your details' });
  };
  const fillDetails = () => {
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Ramesh Patel' } });
    fireEvent.change(screen.getByLabelText('Phone number'), { target: { value: '+91 98765 43210' } });
    fireEvent.change(screen.getByLabelText('City'), { target: { value: 'Junagadh' } });
  };

  it('step 1: nothing pre-chosen; Continue tells what is missing until a role and BOTH boxes are ticked', async () => {
    server();
    renderWithPrefs(<RegisterScreen />);
    expect(screen.getAllByRole('radio').every((r) => r.getAttribute('aria-checked') === 'false')).toBe(true);
    for (const box of screen.getAllByRole('checkbox')) expect(box.getAttribute('aria-checked')).toBe('false');
    expect(screen.getByRole('link', { name: 'Have an account?' }).getAttribute('href')).toBe('/login');
    expect(screen.getByRole('link', { name: 'Back to website' }).getAttribute('href')).toBe('/');
    expect(screen.getByText('Step 1 of 2')).toBeTruthy();

    const next = screen.getByRole('button', { name: 'Continue' });
    fireEvent.click(next);
    expect(screen.getByRole('alert').textContent).toBe('Pick the one role that fits you.');
    fireEvent.click(screen.getByRole('radio', { name: /Vendor/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Terms & Conditions' }));
    fireEvent.click(next);
    expect(screen.getByRole('alert').textContent).toBe('Tick both boxes to continue.');
    expect(next.getAttribute('aria-disabled')).toBe('true');
    // "I agree" inside the Privacy Policy ticks that box (locked dialog from registration).
    fireEvent.click(screen.getByRole('button', { name: 'Privacy Policy' }));
    // Only a text that is there can be agreed to.
    await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: 'I agree' }).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'I agree' }));
    expect(screen.getByRole('checkbox', { name: 'Privacy Policy' }).getAttribute('aria-checked')).toBe('true');
    expect(next.getAttribute('aria-disabled')).toBe('false');
    fireEvent.click(next);
    expect(await screen.findByText('Step 2 of 2')).toBeTruthy();
    // Role is fixed in step 2; back arrow and Cancel registration.
    expect(screen.getByText('Fixed')).toBeTruthy();
    expect(screen.getAllByText('Vendor').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'Cancel registration' }).getAttribute('href')).toBe('/');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('radio', { name: /Vendor/ }).getAttribute('aria-checked')).toBe('true');
  });

  describe('with a demo invite (owner rule 24/12/2026)', () => {
    beforeEach(() => window.history.replaceState(null, '', '/register?invite=ABCDEFGHJK'));
    afterEach(() => {
      vi.useRealTimers();
      window.history.replaceState(null, '', '/register');
    });
    const vendor = () => json({ role: 'VENDOR', days: 15 });

    it('only its role is shown, chosen; both boxes go on; the code goes with the registration', async () => {
      let ended = true;
      server({
        prefill: 'meena@gmail.com',
        invite: vendor,
        register: () => {
          if (!ended) return json({ id: 'u1' }, 201);
          ended = false;
          return json({ code: 'INVITE_NOT_VALID' }, 409);
        },
      });
      renderWithPrefs(<RegisterScreen />);
      // The other roles are never shown, also not while the invite is asked for.
      expect(screen.queryAllByRole('radio')).toHaveLength(0);
      await screen.findByText(/Your invite: Vendor, 15 days free demo/);
      expect(screen.getAllByRole('radio').map((r) => r.getAttribute('aria-checked'))).toEqual(['true']);
      fireEvent.click(screen.getByRole('checkbox', { name: 'Terms & Conditions' }));
      fireEvent.click(screen.getByRole('checkbox', { name: 'Privacy Policy' }));
      expect(await screen.findByText('Step 2 of 2')).toBeTruthy();
      await screen.findByText('Email verified');
      fillDetails();
      fireEvent.click(screen.getByRole('button', { name: 'Continue to dashboard' }));
      // Used up meanwhile: said once, then on without it and with the same role.
      expect((await screen.findByRole('alert')).textContent).toBe('Invite is over. Press Continue.');
      fireEvent.click(screen.getByRole('button', { name: 'Continue to dashboard' }));
      await waitFor(() => expect(replace).toHaveBeenCalledWith('/app'));
      const sent = calls.filter((c) => c.url.endsWith('/auth/register')).map((c) => [c.body?.role, c.body?.inviteCode]);
      expect(sent).toEqual([['vendor', 'ABCDEFGHJK'], ['vendor', undefined]]);
    });

    it('cleared after 2 minutes: its role stays', async () => {
      server({ invite: vendor });
      vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
      renderWithPrefs(<RegisterScreen />);
      await screen.findByText(/Your invite: Vendor/);
      fireEvent.click(screen.getByRole('checkbox', { name: 'Terms & Conditions' }));
      act(() => vi.advanceTimersByTime(125_000));
      expect(screen.getByRole('checkbox', { name: 'Terms & Conditions' }).getAttribute('aria-checked')).toBe('false');
      expect(screen.getAllByRole('radio').map((r) => r.getAttribute('aria-checked'))).toEqual(['true']);
    });

    it('a code that does not work: the normal registration with all five roles', async () => {
      server();
      renderWithPrefs(<RegisterScreen />);
      await waitFor(() => expect(screen.getAllByRole('radio')).toHaveLength(5));
      expect(screen.queryByText(/Your invite/)).toBeNull();
    });
  });

  it('step 2: email code -> verified; full form -> account made -> dashboard', async () => {
    server();
    renderWithPrefs(<RegisterScreen />);
    await step1('Broker');
    fillDetails();
    const finish = screen.getByRole('button', { name: 'Continue to dashboard' });
    fireEvent.click(finish);
    expect(screen.getByRole('alert').textContent).toBe(MESSAGES.en.register.detNeed);
    expect(replace).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ramesh@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    fireEvent.change(await screen.findByLabelText('Enter the 6-digit code'), { target: { value: '123456' } });
    expect(await screen.findByText('Email verified')).toBeTruthy();
    expect(calls.find((c) => c.url.endsWith('/otp/email/send'))?.body).toMatchObject({ purpose: 'register', email: 'ramesh@example.com' });

    expect(finish.getAttribute('aria-disabled')).toBe('false');
    fireEvent.click(finish);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/app'));
    expect(calls.find((c) => c.url.endsWith('/auth/register'))?.body).toEqual({
      role: 'broker',
      acceptTerms: true,
      acceptPrivacy: true,
      policyVersion: 'v3',
      fullName: 'Ramesh Patel',
      phone: '9876543210',
      email: 'ramesh@example.com',
      city: 'Junagadh',
      emailProof: 'proof-123',
    });
  });

  it('email proven at login comes filled and verified (no code, no security check)', async () => {
    server({ prefill: 'meena@gmail.com' });
    renderWithPrefs(<RegisterScreen />);
    await step1('Customer');
    await waitFor(() => expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe('meena@gmail.com'));
    expect(screen.getByText('Email verified')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Send code' })).toBeNull();
    fillDetails();
    fireEvent.click(screen.getByRole('button', { name: 'Continue to dashboard' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/app'));
    expect(calls.find((c) => c.url.endsWith('/auth/register'))?.body).not.toHaveProperty('emailProof');
  });

  it('a new version published meanwhile: back to step 1, both boxes empty; the next try agrees to the new version', async () => {
    let live = 'v3';
    const bodies = () => calls.filter((c) => c.url.endsWith('/auth/register')).map((c) => c.body?.policyVersion);
    server({
      prefill: 'meena@gmail.com',
      policy: () => live,
      register: () => {
        if (live === 'v4') return json({ id: 'u1' }, 201);
        live = 'v4';
        return json({ code: 'POLICY_CHANGED' }, 409);
      },
    });
    renderWithPrefs(<RegisterScreen />);
    await step1('Builder');
    await screen.findByText('Email verified');
    fillDetails();
    fireEvent.click(screen.getByRole('button', { name: 'Continue to dashboard' }));
    expect(await screen.findByText('Step 1 of 2')).toBeTruthy();
    for (const box of screen.getAllByRole('checkbox')) expect(box.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Terms & Conditions' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Privacy Policy' }));
    await waitFor(() => expect(calls.filter((c) => c.url.includes('/policy')).length).toBe(2));
    const next = screen.queryByRole('button', { name: 'Continue' });
    if (next) fireEvent.click(next);
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to dashboard' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/app'));
    expect(bodies()).toEqual(['v3', 'v4']);
  });

  it('server answers in simple words: number already used stays on the form', async () => {
    server({ prefill: 'meena@gmail.com', register: () => json({ code: 'PHONE_TAKEN' }, 409) });
    renderWithPrefs(<RegisterScreen />);
    await step1('Builder');
    await screen.findByText('Email verified');
    fillDetails();
    fireEvent.click(screen.getByRole('button', { name: 'Continue to dashboard' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Number has an account. Log in.');
    expect(replace).not.toHaveBeenCalled();
    // A verified email is locked too; "Change email" opens it, and another email must be verified (owner rule 22/12/2026).
    const email = screen.getByLabelText('Email') as HTMLInputElement;
    expect(email.disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Change email' }));
    expect(email.disabled).toBe(false);
    // Left without a change: still verified, no new code (owner, 23/12/2026).
    fireEvent.blur(email);
    expect(email.disabled).toBe(true);
    expect(screen.getByText('Email verified')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Change email' }));
    fireEvent.change(email, { target: { value: 'other@gmail.com' } });
    expect(screen.queryByText('Email verified')).toBeNull();
    const send = (await screen.findByRole('button', { name: 'Send code' })) as HTMLButtonElement;
    await waitFor(() => expect(send.disabled).toBe(false));
    fireEvent.click(send);
    await screen.findByLabelText('Enter the 6-digit code');
    expect(calls.some((c) => c.url.endsWith('/auth/register/forget'))).toBe(true);
    expect(calls.filter((c) => c.url.endsWith('/otp/email/send'))).toHaveLength(1);
  });

  it('after Send code the email is locked; "Change email" opens it and the code box goes', async () => {
    server();
    renderWithPrefs(<RegisterScreen />);
    await step1('Broker');
    const email = screen.getByLabelText('Email') as HTMLInputElement;
    fireEvent.change(email, { target: { value: 'rames@example.com' } });
    expect(screen.queryByRole('button', { name: 'Change email' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    expect(email.disabled).toBe(true);
    await screen.findByLabelText('Enter the 6-digit code');
    fireEvent.click(screen.getByRole('button', { name: 'Change email' }));
    expect(email.disabled).toBe(false);
    expect((screen.getByRole('button', { name: 'Send code' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(email, { target: { value: 'ramesh@example.com' } });
    expect(screen.queryByLabelText('Enter the 6-digit code')).toBeNull();
    // Off until the next security check is done, as for a person; a press before that does nothing.
    const again = screen.getByRole('button', { name: 'Send code' }) as HTMLButtonElement;
    await waitFor(() => expect(again.disabled).toBe(false));
    fireEvent.click(again);
    fireEvent.change(await screen.findByLabelText('Enter the 6-digit code'), { target: { value: '123456' } });
    await screen.findByText('Email verified');
    expect(email.disabled).toBe(true);
    expect(calls.find((c) => c.url.endsWith('/otp/email/verify'))?.body).toMatchObject({ email: 'ramesh@example.com' });
  });

  it('wrong name / city show a short hint after leaving the field', () => {
    server();
    renderWithPrefs(<RegisterScreen />);
    return step1().then(() => {
      const name = screen.getByLabelText('Full name');
      fireEvent.change(name, { target: { value: 'Ramesh 123' } });
      fireEvent.blur(name);
      expect(screen.getByText('Enter your full name (letters only).')).toBeTruthy();
      const city = screen.getByLabelText('City');
      fireEvent.change(city, { target: { value: '12' } });
      fireEvent.blur(city);
      expect(screen.getByText('Enter your city (letters only).')).toBeTruthy();
    });
  });
  it('step 1 goes on by itself once the role and both boxes are done (owner 16 Dec); after Back it waits', async () => {
    server();
    renderWithPrefs(<RegisterScreen />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Terms & Conditions' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Privacy Policy' }));
    expect(screen.getByText('Step 1 of 2')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /Developer/ }));
    expect(await screen.findByText('Step 2 of 2')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await new Promise((r) => setTimeout(r, 700));
    expect(screen.getByText('Step 1 of 2')).toBeTruthy();
  });

  it('step 2 ends by itself: the code verified with everything filled -> account made -> dashboard', async () => {
    server();
    renderWithPrefs(<RegisterScreen />);
    await step1('Broker');
    fillDetails();
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ramesh@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    fireEvent.change(await screen.findByLabelText('Enter the 6-digit code'), { target: { value: '123456' } });
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/app'));
    expect(calls.filter((c) => c.url.endsWith('/auth/register'))).toHaveLength(1);
    expect(calls.find((c) => c.url.endsWith('/auth/register/check'))?.body).toEqual({
      email: 'ramesh@example.com',
      phone: '9876543210',
      emailProof: 'proof-123',
    });
  });

  it('early check: right after the email is verified, a number that has an account is told at once, with Log in', async () => {
    server({ prefill: 'meena@gmail.com', check: { emailTaken: false, phoneTaken: true } });
    renderWithPrefs(<RegisterScreen />);
    await step1('Builder');
    await screen.findByText('Email verified');
    fillDetails();
    expect((await screen.findByRole('alert')).textContent).toBe('Number has an account. Log in.');
    expect(screen.getByRole('link', { name: 'Go to Log in' }).getAttribute('href')).toBe('/login');
    fireEvent.click(screen.getByRole('button', { name: 'Continue to dashboard' }));
    expect(calls.some((c) => c.url.endsWith('/auth/register'))).toBe(false);
    expect(replace).not.toHaveBeenCalled();
  });

  it('early check: an email another account changed away from is reserved: "use another", no Log in link (owner rule 19 Dec)', async () => {
    server({ prefill: 'meena@gmail.com', check: { emailTaken: false, emailReserved: true, phoneTaken: false } });
    renderWithPrefs(<RegisterScreen />);
    await step1('Builder');
    await screen.findByText('Email verified');
    fillDetails();
    expect((await screen.findByRole('alert')).textContent).toBe('Email used before. Use another.');
    expect(screen.queryByRole('link', { name: 'Go to Log in' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Continue to dashboard' }));
    expect(calls.some((c) => c.url.endsWith('/auth/register'))).toBe(false);
  });

  it('a card left half-filled is cleared after 2 minutes without a tap or key (owner 16 Dec)', async () => {
    server();
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    try {
      renderWithPrefs(<RegisterScreen />);
      fireEvent.click(screen.getByRole('radio', { name: /Vendor/ }));
      act(() => vi.advanceTimersByTime(60_000));
      expect(screen.getByRole('radio', { name: /Vendor/ }).getAttribute('aria-checked')).toBe('true');
      act(() => vi.advanceTimersByTime(65_000));
      expect(screen.getByRole('radio', { name: /Vendor/ }).getAttribute('aria-checked')).toBe('false');
      expect(calls.some((c) => c.url.endsWith('/auth/register/forget'))).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
  it('typing after the moment that would send it cancels the automatic send (a slow check, then a half city)', async () => {
    server({ prefill: 'meena@gmail.com', checkDelay: 300 });
    renderWithPrefs(<RegisterScreen />);
    await step1('Customer');
    await screen.findByText('Email verified');
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Meena Shah' } });
    fireEvent.change(screen.getByLabelText('Phone number'), { target: { value: '98765 43210' } });
    fireEvent.change(screen.getByLabelText('City'), { target: { value: 'Ah' } });
    await new Promise((r) => setTimeout(r, 600));
    expect(calls.some((c) => c.url.endsWith('/auth/register'))).toBe(false);
    // Leaving the finished city field sends it.
    fireEvent.change(screen.getByLabelText('City'), { target: { value: 'Ahmedabad' } });
    fireEvent.blur(screen.getByLabelText('City'));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/app'));
  });
});
