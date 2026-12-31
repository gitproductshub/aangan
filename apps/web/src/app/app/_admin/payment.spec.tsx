import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { SAMPLE_UPI } from '@aangan/validation';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { en } from '../../../i18n/en';
import { renderWithPrefs } from '../../../test-utils';
import type { PaymentSettings } from './payment-types';
import { PaymentScreen } from './PaymentScreen';

const t = en.paySet;
/** Made up, and put together here so that no scan takes it for a real key. */
const madeUp = (...parts: string[]) => parts.join('');
const KEYS = { id: madeUp('rzp_live_', '8example', 'xxQa'), secret: madeUp('only-', 'for-', 'this-test'), webhook: madeUp('its-', 'own-word') };
const NOW: PaymentSettings = {
  method: { provider: 'UPI', mode: 'LIVE' },
  upi: { ...SAMPLE_UPI },
  sample: true,
  keys: [],
  defaults: { method: { provider: 'UPI', mode: 'LIVE' }, upi: { ...SAMPLE_UPI } },
  example: { name: { en: 'Basic', hi: 'Basic', gu: 'Basic' }, price: 499, days: 30 },
};
const open = (settings: PaymentSettings = NOW) => {
  const posts: { path: string; body: unknown }[] = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const path = url.replace('/api/v1', '');
    if (init?.method === 'POST') {
      posts.push({ path, body: JSON.parse(String(init.body)) });
      return new Response(null, { status: 204 });
    }
    return new Response(JSON.stringify(path.startsWith('/admin/payment/qr') ? { svg: '<svg/>' } : settings));
  });
  renderWithPrefs(<PaymentScreen />);
  return posts;
};
const disabled = (el: HTMLElement) => (el as HTMLButtonElement).disabled;
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('Settings > Payment (V5-17)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('says that only a sample ID stands there; a wrong ID cannot be saved, his own is asked about once more', async () => {
    const posts = open();
    await screen.findByText(t.sampleTitle);
    const save = screen.getByRole('button', { name: t.save });
    expect(disabled(save)).toBe(true);
    type('UPI ID', 'aangan@gmail.com');
    fireEvent.blur(screen.getByLabelText('UPI ID'));
    expect(screen.getByRole('alert').textContent).toContain(t.upiWrong);
    expect(disabled(save)).toBe(true);
    type('UPI ID', 'aangan.shop@okhdfcbank');
    expect(screen.getByText('Pay to aangan.shop@okhdfcbank')).toBeTruthy();
    await act(async () => fireEvent.click(save));
    expect(screen.getByRole('dialog', { name: t.askUpi }).textContent).toContain('aangan.shop@okhdfcbank');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: t.yes })));
    await waitFor(() => expect(posts[0]).toMatchObject({ path: '/admin/payment', body: { method: { provider: 'UPI', mode: 'LIVE' }, upi: { id: 'aangan.shop@okhdfcbank', name: 'Aangan' } } }));
  });

  it('a company: keys of the wrong mode are refused before they are sent; without a test payment it cannot be chosen', async () => {
    const posts = open();
    fireEvent.click(await screen.findByRole('radio', { name: new RegExp(t.gateway) }));
    expect(screen.queryByLabelText('UPI ID')).toBeNull();
    const save = screen.getByRole('button', { name: t.save });
    expect(disabled(save)).toBe(true);
    type('Key ID', KEYS.id);
    fireEvent.blur(screen.getByLabelText('Key ID'));
    expect(screen.getByRole('alert').textContent).toContain('This is not a Test key of Razorpay.');
    fireEvent.click(screen.getByRole('button', { name: 'Live' }));
    type('Key Secret', KEYS.secret);
    expect(disabled(save)).toBe(true);
    type('Webhook secret', KEYS.webhook);
    expect(screen.getByLabelText('Key Secret').getAttribute('type')).toBe('password');
    await act(async () => fireEvent.click(save));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: t.keepKeys })));
    await waitFor(() => expect(posts[0]).toMatchObject({ path: '/admin/payment/keys', body: { provider: 'RAZORPAY', mode: 'LIVE', ...KEYS } }));
  });

  it('kept keys show only their hint; tested ones can be chosen', async () => {
    const keys: PaymentSettings['keys'] = [{ provider: 'CASHFREE', mode: 'LIVE', hint: 'TESTab••••22', savedAt: '2026-12-31T10:00:00.000Z', tested: true }];
    const posts = open({ ...NOW, sample: false, upi: { id: 'aangan@ybl', name: 'Aangan' }, keys });
    fireEvent.click(await screen.findByRole('radio', { name: new RegExp(t.gateway) }));
    fireEvent.change(screen.getByRole('combobox', { name: t.company }), { target: { value: 'CASHFREE' } });
    expect(disabled(screen.getByRole('button', { name: t.save }))).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Live' }));
    expect(screen.getByLabelText('App ID').getAttribute('placeholder')).toBe('TESTab••••22');
    expect(screen.queryByLabelText('Webhook secret')).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: t.save })));
    expect(screen.getByRole('dialog', { name: t.askWay }).textContent).toContain('Cashfree (Live)');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: t.yes })));
    await waitFor(() => expect(posts[0]).toMatchObject({ body: { method: { provider: 'CASHFREE', mode: 'LIVE' } } }));
  });
});
