import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../../lib/api';
import { location, renderWithPrefs } from '../../../test-utils';
import { MyPlan } from '../_help/MyPlan';
import { type Member, MemberProvider } from '../member-context';
import { momentText, type MyBillFull, type PaidLine, type PayNow } from './pay-types';
import { PayPage } from './PayPage';

vi.mock('../../../lib/api', async (actual) => ({ ...(await actual<object>()), api: vi.fn() }));
const mocked = vi.mocked(api);
const name = (text: string) => ({ en: text, hi: text, gu: text });
const basic = { role: 'BROKER', tier: 'BASIC', name: name('Basic'), price: 499, days: 30, on: true, features: ['customers'], limits: { properties: 25, leads: 100, photos: 15, videoMinutes: 4 } };
const NEW: MyBillFull = { id: 'one', number: 'INV-1001', state: 'NEW', provider: 'UPI', tier: 'BASIC', what: null, gone: false, name: name('Basic'), days: 30, paise: 49_900, at: '2027-01-01T00:00:00Z', paidAt: null, paper: null, transactionId: null, sentAt: null, until: null, photo: false, reason: null, starts: null, runs: false, trusted: true, pay: { id: 'aangan@okaxis', name: 'Aangan', link: 'upi://pay?pa=aangan@okaxis&am=499.00', qr: '<svg/>' } };
let bill: MyBillFull;
let now: PayNow;
let bills: PaidLine[];
let refuse: string | null;
let sent: { path: string; body: unknown }[];

beforeEach(() => {
  location.pathname = '/app/plan/one';
  sent = [];
  refuse = null;
  bill = NEW;
  bills = [];
  now = { open: true, waiting: null };
  mocked.mockImplementation(async (path, init) => {
    if (init?.method === 'POST') {
      sent.push({ path, body: init.body });
      if (refuse) return { ok: false, status: 409, error: { code: refuse } } as never;
      if (path.endsWith('/sent')) bill = { ...NEW, state: 'WAITING', runs: true, transactionId: '412345678901', until: '2027-01-02T04:30:00Z', pay: null };
      return { ok: true, data: { id: 'one' } } as never;
    }
    if (path === '/my-bills/now') return { ok: true, data: now } as never;
    if (path.startsWith('/my-bills?')) return { ok: true, data: { items: bills, total: bills.length, nextCursor: null } } as never;
    if (path.startsWith('/my-bills/')) return { ok: true, data: bill } as never;
    if (path === '/my-plan/choices') return { ok: true, data: [basic, { ...basic, tier: 'PREMIUM', name: name('Premium'), price: 699 }] } as never;
    if (path === '/my-plan') return { ok: true, data: { plan: null, free: null, numbers: [], features: null, waiting: 0 } } as never;
    return { ok: true, data: { phone: null, whatsapp: null } } as never;
  });
});
afterEach(cleanup);
const show = async (view: ReactElement) => {
  renderWithPrefs(<MemberProvider value={{ role: 'BROKER', status: 'ACTIVE' } as Member}>{view}</MemberProvider>);
  await act(async () => {});
};
const button = (text: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name: text });

describe('paying for a plan (Phase 11.4)', () => {
  it('the bill: amount, number, QR code; only 12 digits can be sent, then the plan is on for 24 hours', async () => {
    await show(<PayPage id="one" />);
    expect(screen.getByText('₹499')).toBeTruthy();
    expect(screen.getByText('INV-1001')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'QR code for the payment' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Pay with a UPI app' }).getAttribute('href')).toBe('upi://pay?pa=aangan@okaxis&am=499.00');
    const field = screen.getByLabelText<HTMLInputElement>(/^UTR/);
    fireEvent.change(field, { target: { value: '4123x' } });
    expect(field.value).toBe('4123');
    fireEvent.blur(field);
    expect(screen.getByText('It has 12 digits. Look once more.')).toBeTruthy();
    expect(button('I have paid').disabled).toBe(true);
    fireEvent.change(field, { target: { value: '111111111111' } });
    expect(button('I have paid').disabled).toBe(true);
    fireEvent.change(field, { target: { value: '4123 4567 8901 99' } });
    expect(field.value).toBe('412345678901');
    vi.stubGlobal('scrollTo', vi.fn());
    await act(async () => void fireEvent.click(button('I have paid')));
    expect(sent).toEqual([{ path: '/my-bills/one/sent', body: { utr: '412345678901' } }]);
    expect(screen.getByRole('heading', { name: 'Basic is on' })).toBeTruthy();
    expect(screen.getByText(momentText('2027-01-02T04:30:00Z').replace(/\s/g, ' '))).toBeTruthy();
  });

  it('through a company: its page is opened; back from there the server is asked until it is paid', async () => {
    bill = { ...NEW, provider: 'RAZORPAY', pay: { company: 'RAZORPAY', started: false } };
    refuse = 'PAYMENT_COMPANY_DOWN';
    await show(<PayPage id="one" />);
    expect(screen.queryByLabelText(/^UTR/)).toBeNull();
    expect(screen.getByText('Aangan never sees your card or UPI details.')).toBeTruthy();
    await act(async () => void fireEvent.click(button('Pay ₹499')));
    expect(sent).toEqual([{ path: '/my-bills/one/page', body: undefined }]);
    expect(screen.getByRole('alert').textContent).toBe('The payment company does not answer.');
    cleanup();

    refuse = null;
    sent = [];
    location.search = 'back=1';
    vi.useFakeTimers();
    bill = { ...bill, pay: { company: 'RAZORPAY', started: true } };
    await show(<PayPage id="one" />);
    expect(screen.getByText('We ask Razorpay about your payment. A moment ...')).toBeTruthy();
    expect(button('Go on with the payment').disabled).toBe(false);
    expect(sent).toEqual([{ path: '/my-bills/one/look', body: undefined }]);
    bill = { ...NEW, provider: 'RAZORPAY', state: 'PAID', transactionId: 'pay_1', pay: null, runs: true };
    await act(async () => vi.advanceTimersByTime(4000));
    expect(screen.getByRole('heading', { name: 'Payment received' })).toBeTruthy();
    expect(screen.getByText('Payment ID')).toBeTruthy();
    // Nothing more is asked then.
    await act(async () => vi.advanceTimersByTime(200_000));
    expect(sent).toHaveLength(2);
    vi.useRealTimers();
    location.search = '';
  });

  it('a number that was used already is said on one line, and nothing typed is lost', async () => {
    refuse = 'UTR_USED';
    await show(<PayPage id="one" />);
    fireEvent.change(screen.getByLabelText(/^UTR/), { target: { value: '412345678901' } });
    await act(async () => void fireEvent.click(button('I have paid')));
    expect(screen.getByRole('alert').textContent).toBe('This number was used already. Look once more.');
    expect(screen.getByLabelText<HTMLInputElement>(/^UTR/).value).toBe('412345678901');
  });

  it('after too many payments that were not there: it never promises the 24 hours', async () => {
    bill = { ...NEW, trusted: false };
    await show(<PayPage id="one" />);
    expect(screen.getAllByText('The plan starts when we have seen the payment.')).toHaveLength(2);
    cleanup();
    bill = { ...NEW, trusted: false, state: 'WAITING', transactionId: '412345678901', pay: null };
    await show(<PayPage id="one" />);
    expect(screen.getByText('We look at the payment. When it is found, Basic starts by itself.')).toBeTruthy();
  });

  it('how a bill stands when it is over, each with its own words', async () => {
    for (const [state, title] of [['PAID', 'Payment received'], ['EXPIRED', 'Still being checked'], ['REFUSED', 'We did not find this payment'], ['CANCELLED', 'This bill is closed']] as const) {
      bill = { ...NEW, state, pay: null, transactionId: '412345678901', reason: state === 'REFUSED' ? 'Nothing came' : null };
      await show(<PayPage id="one" />);
      expect(screen.getByRole('heading', { name: title })).toBeTruthy();
      expect(screen.queryByText('Nothing came') !== null).toBe(state === 'REFUSED');
      expect(screen.queryByRole('button', { name: 'Correct the number' })).toBeNull();
      cleanup();
    }
  });

  it('the plans: a button when he can pay; "Payment starts soon" when not; none while a payment is looked at', async () => {
    location.pathname = '/app/plan';
    await show(<MyPlan />);
    await act(async () => void fireEvent.click(button('Choose plan: Basic')));
    expect(sent).toEqual([{ path: '/my-bills', body: { tier: 'BASIC' } }]);
    cleanup();
    now = { open: false, waiting: null };
    await show(<MyPlan />);
    expect(screen.getByText('Payment starts soon')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Choose plan/ })).toBeNull();
    cleanup();
    now = { open: true, waiting: { ...NEW, state: 'WAITING', until: '2027-01-02T04:30:00Z' } };
    await show(<MyPlan />);
    expect(screen.getByRole('region', { name: 'We are checking your payment' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open' }).getAttribute('href')).toBe('/app/plan/one');
    expect(screen.queryByRole('button', { name: /^Choose plan/ })).toBeNull();
  });

  it('received: the bill is there, with who, what, from when to when and how; the printer gets only the sheet (Phase 11.7)', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    const line = { ...NEW, state: 'PAID' as const, paidAt: '2027-01-01T06:00:00Z', transactionId: '412345678901' };
    bill = { ...line, runs: true, pay: null, paper: { ...line, payer: 'Kiran Vyas', firm: 'Vyas Estate', role: 'BROKER', from: '2027-01-01T06:00:00Z', to: '2027-01-31T06:00:00Z' } };
    await show(<PayPage id="one" />);
    const card = screen.getByRole('region', { name: 'Bill' });
    for (const text of ['Vyas Estate', 'Kiran Vyas', 'INV-1001', 'Broker plan: Basic', '30 days, 01/01/2027 to 31/01/2027', '412345678901', 'Paid in full. Thank you.']) expect(within(card).getByText(text), text).toBeTruthy();
    expect(within(card).getAllByText('₹499')).toHaveLength(2);
    fireEvent.click(within(card).getByRole('button', { name: 'Print or save as PDF' }));
    expect(print).toHaveBeenCalledOnce();
    expect(document.querySelectorAll('body > div > article')).toHaveLength(1);
    cleanup();
    // One that is not paid yet has none.
    bill = { ...NEW, state: 'WAITING', transactionId: '412345678901', until: '2027-01-02T04:30:00Z', pay: null };
    await show(<PayPage id="one" />);
    expect(screen.queryByRole('region', { name: 'Bill' })).toBeNull();
  });

  it('"My bills" on the page of the plan: what each was for, how it stands, a tap opens it; without one it says so (Phase 11.7)', async () => {
    await show(<MyPlan />);
    expect(screen.getByText('No bill yet')).toBeTruthy();
    cleanup();
    bills = [{ ...NEW, id: 'two', number: 'INV-1002', state: 'REFUSED', name: name('Premium'), paise: 69_900 }, { ...NEW, state: 'PAID', paidAt: '2027-01-01T06:00:00Z' }];
    await show(<MyPlan />);
    const rows = within(screen.getByRole('region', { name: 'My bills' })).getAllByRole('link');
    expect(rows.map((r) => r.getAttribute('href'))).toEqual(['/app/plan/two', '/app/plan/one']);
    expect(rows[0]!.textContent).toBe('Premium · 1 monthINV-1002 · 01/01/2027₹699Not found');
    expect(rows[1]!.textContent).toContain('Paid');
  });
});
