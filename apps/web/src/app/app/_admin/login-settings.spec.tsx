import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { en } from '../../../i18n/en';
import { api } from '../../../lib/api';
import { renderWithPrefs } from '../../../test-utils';
import { LoginSettings } from './LoginSettings';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/app/settings/login' }));
// The box of the company itself is not part of this test: a tap solves it.
vi.mock('../../../components/Captcha', () => ({ Captcha: ({ onToken, using }: { onToken: (t: string) => void; using: { provider: string } }) => <button onClick={() => onToken('token')}>{`box ${using.provider}`}</button> }));
const mocked = vi.mocked(api);
const t = en.loginSet;
const START = { method: 'email', email: 'brevo', remember: '7', captcha: 'turnstile', translation: 'gemini' };
let view: { now: Record<string, string>; defaults: Record<string, string>; can: Record<string, string[]>; siteKeys: Record<string, string> };
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
const card = () => within(screen.getByRole('dialog'));
const open = async (what: keyof typeof t.names) => {
  renderWithPrefs(<LoginSettings />, { locale: 'en' });
  await act(async () => {});
  fireEvent.click(button(`${en.admin.view}: ${t.names[what]}`));
};
const pick = (name: RegExp) => fireEvent.click(card().getByRole('radio', { name }));
const why = () => fireEvent.change(card().getByLabelText(en.admin.reason), { target: { value: 'The old one is down' } });
const save = () => card().getByRole<HTMLButtonElement>('button', { name: en.staff.save });
const sent = (path: string) => mocked.mock.calls.filter(([p]) => p === path).flatMap(([, o]) => o?.body ?? []);

beforeEach(() => {
  view = { now: START, defaults: START, can: { method: ['email'], email: ['brevo'], captcha: ['turnstile', 'recaptcha', 'off'], translation: ['gemini', 'off'] }, siteKeys: { turnstile: 'a', recaptcha: 'b' } };
  mocked.mockReset();
  mocked.mockImplementation((path) => Promise.resolve({ ok: true, data: path === '/admin/login' ? structuredClone(view) : path.endsWith('test-email') ? { to: 'me@example.com' } : undefined } as never));
});
afterEach(cleanup);

it('phone login cannot be chosen without an SMS company, and it says why', async () => {
  await open('method');
  for (const name of [/^Phone/, /^Both/]) expect(card().getByRole<HTMLButtonElement>('radio', { name }).disabled).toBe(true);
  expect(card().getAllByText(t.noSms)).toHaveLength(2);
  expect(card().getByText(t.smsHint)).toBeTruthy();
  why();
  expect(save().disabled).toBe(true);
});

it('email: a test to himself; the company without its key is closed', async () => {
  await open('email');
  expect(card().getByRole<HTMLButtonElement>('radio', { name: /^Own domain/ }).disabled).toBe(true);
  await act(async () => fireEvent.click(card().getByRole('button', { name: t.testEmail })));
  expect(sent('/admin/login/test-email')).toEqual([{ provider: 'brevo' }]);
  expect(card().getByText('Sent to me@example.com. Look there before you save.')).toBeTruthy();
});

it('days: 7, 15, 30 or an own number, with a reason', async () => {
  await open('remember');
  why();
  expect(save().disabled).toBe(true);
  fireEvent.click(card().getByRole('button', { name: en.admin.otherDays }));
  fireEvent.change(card().getByLabelText(en.admin.daysLabel, { selector: 'input' }), { target: { value: '45' } });
  await act(async () => fireEvent.click(save()));
  expect(sent('/admin/login').at(-1)).toEqual({ what: 'remember', value: '45', reason: 'The old one is down' });
});

it('another security check is solved once before it can be saved; when it fails nothing is asked again by itself', async () => {
  await open('captcha');
  pick(/^Google reCAPTCHA/);
  why();
  expect(save().disabled).toBe(true);
  mocked.mockResolvedValueOnce({ ok: false, status: 400, error: { code: 'COMPANY_NO_ANSWER' } } as never);
  await act(async () => fireEvent.click(card().getByRole('button', { name: 'box recaptcha' })));
  expect(card().getByText(t.errAnswer)).toBeTruthy();
  expect(save().disabled).toBe(true);
  fireEvent.click(card().getByRole('button', { name: en.otp.captchaRetry }));
  await act(async () => fireEvent.click(card().getByRole('button', { name: 'box recaptcha' })));
  expect(card().getByText(t.works)).toBeTruthy();
  await act(async () => fireEvent.click(save()));
  expect(sent('/admin/login').at(-1)).toEqual({ what: 'captcha', value: 'recaptcha', reason: 'The old one is down' });
});

it('back to how Aangan came: shows what goes back to what', async () => {
  view.now = { ...START, remember: '30', translation: 'off' };
  renderWithPrefs(<LoginSettings />, { locale: 'en' });
  await act(async () => {});
  fireEvent.click(button(en.reset.button));
  expect(card().getAllByRole('term').map((e) => e.textContent)).toEqual([t.names.remember, t.names.translation]);
  why();
  await act(async () => fireEvent.click(card().getByRole('button', { name: en.reset.button })));
  expect(sent('/admin/login/reset')).toEqual([{ reason: 'The old one is down' }]);
});
