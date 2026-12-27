import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../../lib/api';
import { renderWithPrefs } from '../../../test-utils';
import { type Member, MemberProvider } from '../member-context';
import type { RecordFull, RecordLine } from './record-types';
import { RecordScreen } from './RecordScreen';
import { RecordsScreen } from './RecordsScreen';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
const at = '2026-12-20T06:00:00.000Z';
const names = (en: string) => ({ en, hi: null, gu: null });
const terms = { feeKind: 'PERCENT', fee: 1.5, days: 90, exclusive: false, words: null } as const;
const line: RecordLine = {
  id: 'a1', number: 'AG-00012', kind: 'OWNER_BROKER', state: 'ENDED', mine: true, turn: null, offered: false, from: 'Meena Shah', other: 'Bharat Properties',
  property: { purpose: 'SELL', form: 'FLAT', type: names('Flat'), city: names('Junagadh'), area: names('Zanzarda Road'), bhk: 3, size: 1250, unit: 'SQFT', price: 4_500_000, cover: null }, terms, at, answerBy: null, validUntil: null,
};
const full: RecordFull = {
  ...line, no: 2, agreedNo: 2, me: 'Meena Shah', acceptedAt: at, endedAt: at, line: { en: 'Aangan only keeps the record.', hi: '', gu: '' },
  versions: [{ no: 2, mine: false, at, terms }, { no: 1, mine: true, at, terms: { ...terms, fee: 1 } }],
  acts: [{ what: 'SENT', no: 1, mine: true, at, note: null, termsAt: at, moneyAt: at }, { what: 'ENDED', no: 2, mine: null, at, note: 'PROPERTY_REMOVED', termsAt: null, moneyAt: null }],
  from: { id: 'm1', fullName: 'Meena Shah', role: 'CUSTOMER', city: 'Junagadh', email: 'meena@example.com', phone: '+919825011111', closed: false },
  to: { id: 'm2', fullName: 'Bharat Properties', role: 'BROKER', city: 'Junagadh', email: 'bharat@example.com', phone: '+919825022222', closed: true },
  listing: { id: 'l1', there: false, deletedAt: at, address: 'B-402, Shanti Flats' }, project: null, deals: [], test: false,
};
let asked: string[];
let record: RecordFull;
const admin: Member = { id: 'admin-1', fullName: 'Admin', email: 'a@example.com', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20 };
const show = async (ui: React.ReactElement, wide = false) => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: wide, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  renderWithPrefs(<MemberProvider value={admin}>{ui}</MemberProvider>);
  await act(async () => {});
};

describe('Super Admin > Agreements (owner, 25/12/2026)', () => {
  beforeEach(() => {
    asked = [];
    record = full;
    vi.mocked(api).mockImplementation(async (path) => {
      asked.push(path);
      const data = path.includes('/numbers') ? { waiting: 1, active: 2, old: 3, total: 6 } : path.startsWith('/admin/agreements/') ? record : { items: [line], total: 1 };
      return { ok: true, data } as never;
    });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it.each([false, true])('the list: tabs with numbers, the short number of the paper is searched, test accounts apart (computer: %s)', async (wide) => {
    vi.useFakeTimers();
    await show(<RecordsScreen />, wide);
    for (const text of ['Meena Shah', 'Bharat Properties', /AG-00012/]) expect(screen.getByText(text)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Over (3)' }));
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '12' } });
    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(asked.at(-1)).toContain('stand=old&q=12&');
    fireEvent.click(screen.getByRole('button', { name: 'Test accounts' }));
    await act(async () => {});
    expect(asked).toContain('/admin/agreements/numbers?test=1');
    expect(asked.some((path) => path.includes('stand=old&q=12&test=1&'))).toBe(true);
    // The next one starts with the same view (it is kept): back to all.
    fireEvent.click(screen.getByRole('button', { name: 'Test accounts' }));
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /^All/ }));
    await act(() => vi.advanceTimersByTimeAsync(400));
  });

  it('one record of a deleted property: both people in full, every version, names instead of "You", nothing to change', async () => {
    await show(<RecordScreen id="a1" />);
    const main = document.body.textContent ?? '';
    for (const text of ['Meena Shah sent it to Bharat Properties', '+919825011111', 'bharat@example.com', 'Account closed', 'B-402, Shanti Flats', 'The property was deleted on 20/12/2026. This record stays.', 'Agreed terms', 'Terms 1, sent on 20/12/2026', 'The property was deleted.']) expect(main).toContain(text);
    expect(main).not.toContain('You,');
    expect(screen.queryByRole('link', { name: 'Open the property' })).toBeNull();
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Print or save as PDF']);
    expect(screen.getByRole('region', { name: 'Owner' }).querySelector('a')?.getAttribute('href')).toBe('/app/members/m1');
  });

  it('a test account: its mark, no email, no link to a member', async () => {
    record = { ...full, test: true, listing: { ...full.listing!, there: true, deletedAt: null } };
    await show(<RecordScreen id="a1" />);
    expect(screen.getByText('Test')).toBeTruthy();
    expect(document.body.textContent).not.toContain('meena@example.com');
    expect(screen.getByRole('link', { name: 'Open the property' }).getAttribute('href')).toBe('/app/listings/l1');
    expect(screen.getByRole('region', { name: 'Owner' }).querySelector('a')).toBeNull();
  });

  it('what a customer looks for: no property, both brokers named, never the customer', async () => {
    record = { ...full, kind: 'NEED', listing: null, property: { ...full.property, city: null, size: null, unit: null, form: null, price: 5_000_000 } };
    await show(<RecordScreen id="a1" />);
    const main = document.body.textContent ?? '';
    for (const text of ['asked Bharat Properties for a property for a customer', 'Wants to buy: ', 'Up to ₹50 lakh']) expect(main).toContain(text);
    expect(screen.getByRole('region', { name: 'What a customer looks for' }).querySelector('a')).toBeNull();
    expect(screen.getByRole('region', { name: 'Broker with the customer' })).toBeTruthy();
  });
});
