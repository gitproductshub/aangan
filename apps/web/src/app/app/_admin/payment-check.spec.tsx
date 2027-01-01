import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { en } from '../../../i18n/en';
import { location, renderWithPrefs } from '../../../test-utils';
import { type Member, MemberProvider } from '../member-context';
import type { CheckRow } from './payment-types';
import { PaymentScreen } from './PaymentScreen';

const t = en.paySet;
const admin: Member = { id: 'a', fullName: 'Admin', email: 'a@example.com', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20 };
const row = (id: string, more: Partial<CheckRow> = {}): CheckRow => ({
  id,
  number: 'INV-1001',
  state: 'WAITING',
  what: null,
  member: { id: `m-${id}`, fullName: `Ketan ${id}`, role: 'BROKER' },
  name: { en: 'Basic', hi: 'Basic', gu: 'Basic' },
  days: 30,
  paise: 49_900,
  utr: `41234567890${id}`,
  sentAt: '2026-12-30T04:30:00.000Z',
  until: null,
  photo: false,
  ...more,
});

const open = (items: CheckRow[], answer = () => new Response(null, { status: 204 })) => {
  location.search = 'show=check';
  const calls: { path: string; body?: unknown }[] = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const path = url.replace('/api/v1', '');
    calls.push({ path, ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}) });
    if (init?.method === 'POST') return answer();
    if (path === '/admin/payments/waiting') return new Response(JSON.stringify({ waiting: 3 }));
    if (path.startsWith('/admin/payments/check')) return new Response(JSON.stringify({ items, total: items.length }));
    return new Response(JSON.stringify({}));
  });
  renderWithPrefs(<MemberProvider value={admin}><PaymentScreen /></MemberProvider>);
  return calls;
};
const line = async (name: string) => (await screen.findByText(name)).closest('tr') as HTMLElement;

describe('"UPI check" (V5-18; Phase 11.5)', () => {
  afterEach(() => {
    cleanup();
    location.search = '';
    vi.unstubAllGlobals();
  });

  it('how each payment stands, and what can be done; the tab says how many wait', async () => {
    open([row('1', { until: new Date(Date.now() + 22.5 * 3_600_000).toISOString() }), row('2'), row('3', { state: 'EXPIRED' }), row('4', { state: 'PAID' }), row('5', { state: 'REFUSED' })]);
    const buttons = async (name: string) => within(await line(name)).queryAllByRole('button').map((b) => b.textContent);
    expect((await line('Ketan 1')).textContent).toContain('Runs, 23 hours left');
    expect((await line('Ketan 1')).textContent).toContain('412345678901');
    expect(await buttons('Ketan 1')).toEqual([t.yesPaid, t.noPaid]);
    expect((await line('Ketan 2')).textContent).toContain(t.notOn);
    expect((await line('Ketan 3')).textContent).toContain(t.dayOver);
    expect(await buttons('Ketan 3')).toEqual([t.yesPaid, t.noPaid]);
    expect(await buttons('Ketan 4')).toEqual([]);
    expect((await line('Ketan 5')).textContent).toContain(t.isUnpaid);
    expect(await buttons('Ketan 5')).toEqual([t.after]);
    expect(screen.getByRole('button', { name: `${t.check}3` })).toBeTruthy();
  });

  it('"Payment received" asks once with amount and number; "Not received" needs a reason', async () => {
    const calls = open([row('1')]);
    fireEvent.click(within(await line('Ketan 1')).getByRole('button', { name: t.yesPaid }));
    const ask = screen.getByRole('dialog', { name: t.askYes });
    expect(ask.textContent).toContain('Ketan 1: ₹499, UTR 412345678901');
    await act(async () => fireEvent.click(within(ask).getByRole('button', { name: t.yesPaid })));
    await waitFor(() => expect(calls.some((c) => c.path === '/admin/payments/1/found')).toBe(true));
    expect(await screen.findByText(t.paidToast)).toBeTruthy();

    fireEvent.click(within(await line('Ketan 1')).getByRole('button', { name: t.noPaid }));
    const no = screen.getByRole('dialog', { name: t.askNo });
    const send = within(no).getByRole<HTMLButtonElement>('button', { name: t.noPaid });
    expect(send.disabled).toBe(true);
    fireEvent.change(within(no).getByRole('textbox'), { target: { value: t.notFoundReasons[0] } });
    await act(async () => fireEvent.click(send));
    await waitFor(() => expect(calls.find((c) => c.path === '/admin/payments/1/not-found')?.body).toEqual({ reason: t.notFoundReasons[0] }));
  });

  it('somebody was faster: one plain line in the card', async () => {
    open([row('1')], () => new Response(JSON.stringify({ statusCode: 409, code: 'BILL_DECIDED' }), { status: 409 }));
    fireEvent.click(within(await line('Ketan 1')).getByRole('button', { name: t.yesPaid }));
    const ask = screen.getByRole('dialog', { name: t.askYes });
    await act(async () => fireEvent.click(within(ask).getByRole('button', { name: t.yesPaid })));
    expect((await screen.findByRole('alert')).textContent).toContain(t.errDecided);
  });

  it('the test accounts are a list of their own; the picture opens in a card; nothing waits = one line', async () => {
    const calls = open([row('1', { photo: true })]);
    fireEvent.click(within(await line('Ketan 1')).getByRole('button', { name: t.shot }));
    expect(screen.getByRole('img', { name: t.shot }).getAttribute('src')).toBe('/api/v1/admin/payments/1/photo/big');
    fireEvent.click(screen.getByRole('button', { name: en.common.close }));
    fireEvent.click(screen.getByRole('button', { name: en.locker.admin.tests }));
    await waitFor(() => expect(calls.some((c) => c.path.startsWith('/admin/payments/check?test=1'))).toBe(true));
    cleanup();
    open([]);
    expect(await screen.findByText(t.checkNone)).toBeTruthy();
  });
});
