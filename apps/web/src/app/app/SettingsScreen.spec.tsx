import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithPrefs, replace } from '../../test-utils';
import { AccountScreen } from './AccountScreen';
import { type Member, MemberProvider } from './member-context';
import { SettingsScreen } from './SettingsScreen';
import { ConsentScreen } from './StateScreen';

const profile = { fullName: 'Ramesh Patel', email: 'ramesh@example.com', city: 'Junagadh', phoneMasked: '+91 98••••3210', phoneChange: { waiting: null, refused: null, nextAt: null }, rera: null, dataRequestOpen: false };
const devices = [{ id: 'd1', kind: 'PHONE', label: 'Chrome on Android', lastSeenAt: new Date().toISOString(), current: true }];

/** Manage account (or Settings) as the panel shows it, for a role. */
function renderAccount(role: Member['role'] = 'BROKER', screenOf = <AccountScreen />) {
  const member: Member = { id: 'm1', fullName: 'Ramesh Patel', email: 'ramesh@example.com', role, status: 'ACTIVE', sessionKind: 'remembered', demo: null };
  return renderWithPrefs(
    <MemberProvider value={member}>
      {screenOf}
    </MemberProvider>,
  );
}

function serve(extra: Record<string, () => Response> = {}) {
  const calls: { url: string; body?: unknown }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const u = String(url);
    calls.push({ url: u, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    for (const [end, make] of Object.entries(extra)) if (u.endsWith(end)) return make();
    if (u.endsWith('/account/profile')) return new Response(JSON.stringify(profile));
    if (u.endsWith('/account/devices')) return new Response(JSON.stringify(devices));
    if (u.endsWith('/captcha/config')) return new Response(JSON.stringify({ provider: 'off' }));
    return new Response(null, { status: 204 });
  });
  return calls;
}

describe('Settings and Manage account (Phase 1.9; apart since 23/12/2026)', () => {
  beforeEach(() => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    replace.mockClear();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows the profile (phone hidden in the middle), devices', async () => {
    serve();
    renderAccount();
    expect(await screen.findByDisplayValue('Ramesh Patel')).toBeTruthy();
    expect(screen.getByText('+91 98••••3210')).toBeTruthy();
    expect(screen.getByText('Chrome on Android')).toBeTruthy();
    expect(screen.getByText('This device')).toBeTruthy();
  });

  it('phone number: a request for a new one; waiting, refused and the 90 days pause are said in words', async () => {
    let change: object = profile.phoneChange;
    const calls = serve({ '/account/profile': () => new Response(JSON.stringify({ ...profile, phoneChange: change })) });
    renderAccount();
    fireEvent.click(await screen.findByRole('button', { name: 'Change phone number' }));
    const send = screen.getByRole<HTMLButtonElement>('button', { name: 'Send request' });
    fireEvent.change(screen.getByLabelText('New phone number'), { target: { value: '12345' } });
    expect(send.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('New phone number'), { target: { value: '9812345678' } });
    change = { waiting: '+91 98••••5678', refused: null, nextAt: null };
    fireEvent.click(send);
    expect(await screen.findByText('New number +91 98••••5678 is waiting for approval.')).toBeTruthy();
    expect(calls.find((c) => c.url.endsWith('/account/phone/ask'))?.body).toEqual({ phone: '9812345678' });
    expect(screen.queryByRole('button', { name: 'Change phone number' })).toBeNull();
    // Decided meanwhile (live event): only the phone line is new, a name typed just now stays.
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Ramesh P' } });
    change = { waiting: null, refused: 'Number is not yours', nextAt: null };
    window.dispatchEvent(new Event('aangan:profile'));
    expect(await screen.findByText('Not approved: Number is not yours')).toBeTruthy();
    expect(screen.getByDisplayValue('Ramesh P')).toBeTruthy();
    change = { waiting: null, refused: null, nextAt: '2027-03-01T06:30:00.000Z' };
    window.dispatchEvent(new Event('aangan:profile'));
    expect(await screen.findByText('You can change it again from 01/03/2027.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Change phone number' })).toBeNull();
  });

  it('RERA number: only a builder / developer has the line; sent, being checked, badge, refused', async () => {
    let rera: object = { verified: null, waiting: null, refused: null };
    const calls = serve({ '/account/profile': () => new Response(JSON.stringify({ ...profile, rera })) });
    renderAccount('BUILDER');
    fireEvent.click(await screen.findByRole('button', { name: 'RERA number' }));
    const send = screen.getByRole<HTMLButtonElement>('button', { name: 'Send' });
    const box = screen.getByLabelText('RERA number', { selector: 'input' });
    fireEvent.change(box, { target: { value: 'RERA' } });
    fireEvent.blur(box);
    expect(send.disabled).toBe(true);
    expect(screen.getByText('Write the number as on the RERA certificate.')).toBeTruthy();
    fireEvent.change(box, { target: { value: 'pr/gj/junagadh/raa00001' } });
    rera = { verified: null, waiting: 'PR/GJ/JUNAGADH/RAA00001', refused: null };
    fireEvent.click(send);
    expect(await screen.findByText('Being checked')).toBeTruthy();
    expect(calls.find((c) => c.url.endsWith('/account/rera/ask'))?.body).toEqual({ number: 'pr/gj/junagadh/raa00001' });
    rera = { verified: 'PR/GJ/JUNAGADH/RAA00001', waiting: null, refused: null };
    window.dispatchEvent(new Event('aangan:profile'));
    expect(await screen.findByText('Verified')).toBeTruthy();
    rera = { verified: null, waiting: null, refused: { number: 'PR/GJ/JUNAGADH/RAA00001', reason: 'Not on the RERA site' } };
    window.dispatchEvent(new Event('aangan:profile'));
    expect(await screen.findByText('Not approved: Not on the RERA site')).toBeTruthy();
    cleanup();
    serve();
    renderAccount('BROKER');
    await screen.findByText('+91 98••••3210');
    expect(screen.queryByText('RERA number')).toBeNull();
  });

  it('staff see in Settings only what their staff role opens', () => {
    serve();
    const member: Member = { id: 's1', fullName: 'Meena', email: 's@example.com', role: 'STAFF', status: 'ACTIVE', sessionKind: 'admin', demo: null, rights: ['members.phone'] };
    renderWithPrefs(<MemberProvider value={member}><SettingsScreen /></MemberProvider>);
    expect(screen.getByRole('link', { name: /Phone number changes/ }).getAttribute('href')).toBe('/app/settings/phones');
    for (const name of ['Staff', 'Security', 'Demo', 'Who changed what']) expect(screen.queryByRole('link', { name })).toBeNull();
    cleanup();
    renderWithPrefs(<MemberProvider value={{ ...member, rights: ['tickets.work'] }}><SettingsScreen /></MemberProvider>);
    expect(screen.queryByRole('link', { name: /Phone number changes/ })).toBeNull();
  });

  it('Save stays off until something changed and is right; saves name and city', async () => {
    const calls = serve();
    renderAccount();
    const save = await screen.findByRole('button', { name: 'Save changes' });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'R' } });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Suresh Shah' } });
    expect((save as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/account/profile') && (c.body as { fullName?: string })?.fullName === 'Suresh Shah')).toBe(true));
  });

  it('theme has Light / Dark / Auto and text size 3 steps; Auto is saved', async () => {
    serve();
    renderAccount('BROKER', <SettingsScreen />);
    // Only Super Admin changes the texts (23/12/2026).
    expect(screen.queryByRole('link', { name: 'Edit Terms & Privacy' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Terms & Conditions' }).getAttribute('href')).toBe('/terms');
    expect(screen.getByRole('link', { name: 'Privacy Policy' }).getAttribute('href')).toBe('/privacy');
    // The account itself is not here (owner, 23/12/2026).
    expect(screen.queryByLabelText('Full name')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete account' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Auto' }));
    expect(document.documentElement.dataset.theme).toBe('auto');
    fireEvent.click(screen.getByRole('button', { name: 'Large' }));
    expect(document.documentElement.dataset.text).toBe('large');
  });

  it('Super Admin has "Edit Terms & Privacy" in Settings', () => {
    serve();
    renderAccount('SUPER_ADMIN', <SettingsScreen />);
    expect(screen.getByRole('link', { name: 'Edit Terms & Privacy' }).getAttribute('href')).toBe('/app/settings/policy');
  });

  it('log out from all devices calls the server and goes to login', async () => {
    const calls = serve();
    renderAccount();
    fireEvent.click(await screen.findByRole('button', { name: 'Log out from all devices' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login'));
    expect(calls.some((c) => c.url.endsWith('/account/logout-all'))).toBe(true);
  });

  it('data request: one tap, then the button is off with a note', async () => {
    const calls = serve();
    renderAccount();
    fireEvent.click(await screen.findByRole('button', { name: 'Request my data' }));
    await waitFor(() => expect(screen.getByText('Your request is with the Aangan team.')).toBeTruthy());
    expect(calls.some((c) => c.url.endsWith('/account/data-request'))).toBe(true);
    expect((screen.getByRole('button', { name: 'Request my data' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('delete account: the dialog needs phone + email + the sent code before the red button works', async () => {
    serve({ '/otp/email/send': () => new Response(JSON.stringify({ resendAfterSeconds: 30, expiresInSeconds: 300 })) });
    renderAccount();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Delete account' }))[0] as HTMLElement);
    const dialog = await screen.findByRole('dialog', { name: 'Delete account' });
    const del = screen.getByRole('button', { name: 'Delete my account' }) as HTMLButtonElement;
    expect(del.disabled).toBe(true);
    expect(dialog.textContent).toContain('This cannot be undone.');
    fireEvent.change(screen.getByLabelText('Phone number'), { target: { value: '9876543210' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ramesh@example.com' } });
    expect(del.disabled).toBe(true);
    // The code box only appears after "Send code" (the security check is off in this test).
    expect(screen.queryByLabelText('Enter the 6-digit code')).toBeNull();
  });

  it('Super Admin and staff do not see Delete account; the other roles do', async () => {
    serve();
    for (const role of ['SUPER_ADMIN', 'STAFF', 'CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR'] as const) {
      renderAccount(role);
      await screen.findByRole('button', { name: 'Request my data' });
      expect(screen.queryAllByRole('button', { name: 'Delete account' })).toHaveLength(['SUPER_ADMIN', 'STAFF'].includes(role) ? 0 : 1);
      cleanup();
    }
  });

  it('change email: code to the current email, then the new email + its code; closing half-way asks first', async () => {
    const json = (body: unknown) => () => new Response(JSON.stringify(body));
    const calls = serve({
      '/account/email/send-old': json({ resendAfterSeconds: 30, expiresInSeconds: 300 }),
      '/account/email/verify-old': json({ oldProof: 'p1' }),
      '/account/email/send-new': json({ resendAfterSeconds: 30, expiresInSeconds: 300 }),
      '/account/email/confirm': json({ email: 'new@example.com' }),
    });
    renderAccount();
    fireEvent.click(await screen.findByRole('button', { name: 'Change email' }));
    const dialog = await screen.findByRole('dialog', { name: 'Change email' });
    expect(dialog.textContent).toContain('ramesh@example.com');
    const next = screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    const code = await screen.findByLabelText('Enter the 6-digit code');
    // Closing now asks first; "No, continue" keeps the dialog.
    fireEvent.click(screen.getAllByRole('button', { name: 'Cancel' })[0]!);
    fireEvent.click(await screen.findByRole('button', { name: 'No, continue' }));
    expect(screen.getByRole('dialog', { name: 'Change email' })).toBeTruthy();
    // A full code goes on by itself.
    fireEvent.change(code, { target: { value: '123456' } });
    await screen.findByText('Current email checked');
    expect(calls.find((c) => c.url.endsWith('/account/email/verify-old'))?.body).toEqual({ code: '123456' });

    const send = screen.getByRole('button', { name: 'Send code' }) as HTMLButtonElement;
    fireEvent.change(screen.getByLabelText('New email'), { target: { value: 'RAMESH@example.com' } });
    expect(send.disabled).toBe(true);
    expect(screen.getByText('This is already your email.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('New email'), { target: { value: 'new@example.com' } });
    // Locked while its code is on the way; only "Edit email" opens it (owner, 22/12/2026).
    const field = screen.getByLabelText('New email') as HTMLInputElement;
    fireEvent.change(field, { target: { value: 'neww@example.com' } });
    expect(screen.queryByRole('button', { name: 'Edit email' })).toBeNull();
    fireEvent.click(send);
    expect(field.disabled).toBe(true);
    await screen.findByLabelText('Enter the 6-digit code');
    expect(field.disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Edit email' }));
    expect(field.disabled).toBe(false);
    expect(field.value).toBe('neww@example.com');
    // Not changed: no second code from here; leaving the field locks it again (owner, 23/12/2026).
    expect((screen.getByRole('button', { name: 'Send code' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.blur(field);
    expect(field.disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Edit email' }));
    fireEvent.change(field, { target: { value: 'new@example.com' } });
    expect(screen.queryByLabelText('Enter the 6-digit code')).toBeNull();
    // No wait: the 30 seconds were for the other address.
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    fireEvent.change(await screen.findByLabelText('Enter the 6-digit code'), { target: { value: '654321' } });
    expect(await screen.findByText('Email changed')).toBeTruthy();
    expect(calls.filter((c) => c.url.endsWith('/account/email/send-new')).at(-1)?.body).toMatchObject({ email: 'new@example.com', oldProof: 'p1' });
    expect(calls.find((c) => c.url.endsWith('/account/email/confirm'))?.body).toEqual({ email: 'new@example.com', oldProof: 'p1', code: '654321' });
  });

  it('change email: a too-old step 1 goes back to the start with a one-line message', async () => {
    const json = (body: unknown) => () => new Response(JSON.stringify(body));
    serve({
      '/account/email/send-old': json({ resendAfterSeconds: 0, expiresInSeconds: 300 }),
      '/account/email/verify-old': json({ oldProof: 'p1' }),
      '/account/email/send-new': json({ refused: true, statusCode: 400, code: 'EMAIL_CHANGE_RESTART' }),
    });
    renderAccount();
    fireEvent.click(await screen.findByRole('button', { name: 'Change email' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Send code' }));
    fireEvent.change(await screen.findByLabelText('Enter the 6-digit code'), { target: { value: '123456' } });
    fireEvent.change(await screen.findByLabelText('New email'), { target: { value: 'new@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
    expect(await screen.findByText('Time is over. Please start again.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Next' })).toBeTruthy();
  });

  it('consent screen: Continue only with both boxes ticked, then saves the live version', async () => {
    const calls = serve();
    const done = vi.fn();
    renderWithPrefs(<ConsentScreen policyVersion="2026-12-12" onDone={done} />);
    const go = screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement;
    expect(go.disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox', { name: 'I agree to the Terms & Conditions' }));
    expect(go.disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox', { name: 'I agree to the Privacy Policy' }));
    expect(go.disabled).toBe(false);
    fireEvent.click(go);
    await waitFor(() => expect(done).toHaveBeenCalled());
    expect(calls.find((c) => c.url.endsWith('/account/consent'))?.body).toEqual({ acceptTerms: true, acceptPrivacy: true, policyVersion: '2026-12-12' });
  });

  it('published again while the question was open: the ticks go, it says so, and the panel asks for the new version', async () => {
    serve({ '/account/consent': () => new Response(JSON.stringify({ code: 'POLICY_CHANGED' }), { status: 409 }) });
    const done = vi.fn();
    const ask = vi.fn();
    window.addEventListener('aangan:profile', ask);
    renderWithPrefs(<ConsentScreen policyVersion="v3" onDone={done} />);
    for (const box of screen.getAllByRole('checkbox')) fireEvent.click(box);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(ask).toHaveBeenCalled());
    window.removeEventListener('aangan:profile', ask);
    for (const box of screen.getAllByRole('checkbox')) expect(box.getAttribute('aria-checked')).toBe('false');
    expect(done).not.toHaveBeenCalled();
  });
});
