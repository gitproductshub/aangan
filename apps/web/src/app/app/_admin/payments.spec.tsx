import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { location, renderWithPrefs } from '../../../test-utils';
import { momentText } from '../_plan/pay-types';
import { type Member, MemberProvider } from '../member-context';
import { OnePayment } from './OnePayment';
import type { PaymentFull, PaymentLine, PaymentNumbers } from './payment-types';
import { PaymentsScreen } from './PaymentsScreen';

const admin: Member = { id: 'a1', fullName: 'Admin', email: 'a@example.com', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20 };
const finance: Member = { ...admin, id: 'f1', fullName: 'Hetal', role: 'STAFF', rights: ['finance.view'] };
const name = { en: 'Normal', hi: 'Normal', gu: 'Normal' };
const line: PaymentLine = { id: 'p1', number: 'INV-1004', state: 'PAID', provider: 'UPI', tier: 'NORMAL', what: null, name, days: 30, paise: 59_900, at: '2026-12-30T04:30:00Z', paidAt: '2026-12-31T05:00:00Z', member: { id: 'm1', fullName: 'Kiran Vyas', firm: 'Vyas Estate', role: 'BROKER' }, transactionId: '412345678901' };
const NUMBERS: PaymentNumbers = { total: 9, PAID: 5, WAITING: 3, REFUSED: 1, UNPAID: 2, month: { paise: 209_600, n: 4 } };
let one: PaymentFull;
let items: PaymentLine[];
let asked: string[];
let sent: { path: string; body: unknown }[];

const show = async (ui: React.ReactElement, member = admin, wide = true) => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: wide, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  renderWithPrefs(<MemberProvider value={member}>{ui}</MemberProvider>);
  await act(async () => {});
};
const tap = async (label: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name: label }));
  await act(async () => {});
};

describe('Payments and bills (P1, P7 Finance Manager; Phase 11.7)', () => {
  beforeEach(() => {
    location.search = '';
    asked = [];
    sent = [];
    items = [line];
    one = { ...line, sentAt: '2026-12-30T04:31:00Z', decidedAt: '2026-12-31T05:00:00Z', decidedBy: 'Hetal Shah', reason: null, photo: false, test: false, bill: { ...line, transactionId: '412345678901', payer: 'Kiran Vyas', firm: 'Vyas Estate', role: 'BROKER', from: '2026-12-30T04:31:00Z', to: '2027-01-29T04:31:00Z' } };
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      const path = url.replace('/api/v1', '');
      if (init?.method === 'POST') {
        sent.push({ path, body: JSON.parse(String(init.body)) });
        return new Response(null, { status: 204 });
      }
      asked.push(path);
      const data = path.startsWith('/admin/payments/numbers') ? NUMBERS : path.startsWith('/admin/payments/p1') ? one : path.startsWith('/admin/payments/check') ? { items: [], total: 0 } : { items, total: items.length, nextCursor: null };
      return new Response(JSON.stringify(data));
    });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('the money of this month and what waits on top; every payment with who, what, how much, how, and its bill', async () => {
    await show(<PaymentsScreen />);
    expect(screen.getByRole('button', { name: /Received this month.*₹2,096.*4 payments/ })).toBeTruthy();
    const row = screen.getByText('Kiran Vyas').closest('tr') as HTMLElement;
    for (const text of ['Vyas Estate', 'Broker', 'Normal · 1 month', '₹599', '412345678901', '31/12/2026', 'Paid']) expect(within(row).getByText(text), text).toBeTruthy();
    expect(within(row).getByRole('link', { name: 'View: INV-1004' }).getAttribute('href')).toBe('/app/payments/p1');
    // A UTR has 12 digits: it is never cut to a phone number.
    vi.useFakeTimers();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '787238581662' } });
    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(asked).toContain('/admin/payments?q=787238581662&limit=20');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } });
    await act(() => vi.advanceTimersByTimeAsync(400));
    vi.useRealTimers();
    await tap('Not received');
    expect(asked).toContain('/admin/payments?show=REFUSED&limit=20');
    await tap('Test accounts');
    expect(asked).toContain('/admin/payments?show=REFUSED&test=1&limit=20');
    expect(asked).toContain('/admin/payments/numbers?test=1');
    await tap(/^To check \(3\)/);
    expect(screen.getByText('UPI check')).toBeTruthy();
    expect(asked.some((path) => path.startsWith('/admin/payments/check'))).toBe(true);
  });

  it('the Finance Manager: the same on a phone, without the test accounts; the member is no link without that right', async () => {
    await show(<PaymentsScreen />, finance, false);
    expect(screen.queryByRole('button', { name: 'Test accounts' })).toBeNull();
    expect(screen.getByRole('link', { name: /Kiran Vyas/ }).textContent).toContain('₹599 Normal · 1 month');
    cleanup();
    await show(<OnePayment id="p1" />, finance);
    expect(screen.queryByRole('link', { name: 'Kiran Vyas' })).toBeNull();
    cleanup();
    await show(<OnePayment id="p1" />, admin);
    expect(screen.getByRole('link', { name: 'Kiran Vyas' }).getAttribute('href')).toBe('/app/members/m1');
  });

  it('one payment: what happened and by whom, and the bill; one that waits is decided here, and has no bill yet', async () => {
    await show(<OnePayment id="p1" />);
    const steps = within(screen.getByRole('region', { name: 'What happened' })).getAllByRole('listitem').map((li) => li.textContent);
    expect(steps).toEqual([`Bill made${momentText('2026-12-30T04:30:00Z')}`, `Payment sent${momentText('2026-12-30T04:31:00Z')}`, `Payment received${momentText('2026-12-31T05:00:00Z')}, by Hetal Shah`]);
    expect(within(screen.getByRole('region', { name: 'Bill' })).getByText('Broker plan: Normal')).toBeTruthy();
    expect(screen.queryByText('Is the money in the bank?')).toBeNull();
    cleanup();
    one = { ...one, state: 'WAITING', paidAt: null, decidedAt: null, decidedBy: null, bill: null };
    await show(<OnePayment id="p1" />);
    expect(screen.getByText('No bill yet')).toBeTruthy();
    await tap('Payment received');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Payment received' }));
    await act(async () => {});
    expect(sent).toEqual([{ path: '/admin/payments/p1/found', body: {} }]);
  });
});
