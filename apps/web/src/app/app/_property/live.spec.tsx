import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../../lib/api';
import { renderWithPrefs } from '../../../test-utils';
import { type Member, MemberProvider } from '../member-context';
import { MyProperty } from './MyProperty';
import type { ListingFull, ListingStatus, MySummary } from './property-types';
import { PropertyScreen } from './PropertyScreen';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
const mocked = vi.mocked(api);
const DAY = 86_400_000;
const at = (days: number) => new Date(Date.now() + days * DAY + 1000).toISOString();
const member: Member = { id: 'c1', fullName: 'Kiran Vyas', email: 'kiran@example.com', role: 'CUSTOMER', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 };
const base = {
  id: 'l1', purpose: 'SELL', status: 'LIVE', step: 'words', typeId: null, type: { en: 'Flat', hi: null, gu: null }, form: 'HOME', city: { en: 'Junagadh', hi: null, gu: null }, area: { en: 'Zanzarda Road', hi: null, gu: null },
  size: 1000, unit: 'SQFT', price: 4_500_000, bhk: 3, amenities: [], files: [], cover: null, description: null, address: null, pin: null, updatedAt: at(0), sentAt: at(-20), rejectReason: null,
  liveUntil: at(41), confirmedAt: at(-3.5), negotiating: false, soldAt: null, ask: false, hiddenFrom: at(15), renew: false,
} as unknown as ListingFull;
let listing: ListingFull;
let summary: MySummary;
let sent: { path: string; body: unknown }[];
const show = async (ui: React.ReactElement) => {
  renderWithPrefs(<MemberProvider value={member}>{ui}</MemberProvider>, { locale: 'en' });
  await act(async () => {});
};
const tap = async (name: string, box: Pick<typeof screen, 'getByRole'> = screen) => {
  fireEvent.click(box.getByRole('button', { name }));
  await act(async () => {});
};
const buttons = () => within(screen.getByText(/^(It is Live|Hidden from|The 60 days are over|Not approved|Sold|Aangan is checking it)/, { selector: 'section:last-of-type > h3' }).closest('section')!).getAllByRole('button').map((b) => b.textContent);

describe('a property of the member while it is Live (Phase 3.4)', () => {
  beforeEach(() => {
    window.matchMedia = vi.fn().mockImplementation(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    listing = { ...base };
    sent = [];
    const none = Object.fromEntries((['DRAFT', 'WAITING', 'LIVE', 'HIDDEN', 'EXPIRED', 'REJECTED', 'SOLD'] as ListingStatus[]).map((s) => [s, 0])) as MySummary['counts'];
    summary = { counts: { ...none, LIVE: 2, SOLD: 1 }, used: 2, most: 3, ask: [], renew: [] };
    mocked.mockImplementation(async (path, init) => {
      if (init?.method === 'POST') {
        sent.push({ path, body: init.body });
        return { ok: true, data: undefined as never };
      }
      return { ok: true, data: (path === '/my-listings/summary' ? summary : path.startsWith('/my-listings?') ? { items: [listing], total: 1 } : listing) as never };
    });
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('Live: until when, last confirmed, price and "offer in talks" at once, sold after a question', async () => {
    await show(<PropertyScreen id="l1" />);
    expect(screen.getByText(/^Live until \d\d\/\d\d\/\d{4}\.$/)).toBeTruthy();
    expect(screen.getByText('Last confirmed 3 days ago')).toBeTruthy();
    expect(buttons()).toEqual(['Available', 'Offer in talks', 'Mark as sold', 'Change price', 'Edit', 'Make a copy', 'Delete']);
    await tap('Offer in talks');
    expect(sent.at(-1)).toEqual({ path: '/my-listings/l1/deal', body: { on: true } });
    await tap('Change price');
    const card = within(screen.getByRole('dialog'));
    expect(card.getByRole<HTMLButtonElement>('button', { name: 'Save' }).disabled).toBe(true);
    fireEvent.change(card.getByLabelText('Your price'), { target: { value: '4200000' } });
    await tap('Save', card);
    expect(sent.at(-1)).toEqual({ path: '/my-listings/l1/price', body: { price: 4_200_000 } });
    expect(screen.queryByRole('dialog')).toBeNull();
    await tap('Mark as sold');
    await tap('Mark as sold', within(screen.getByRole('dialog')));
    expect(sent.at(-1)?.path).toBe('/my-listings/l1/sold');
  });

  it('"Still available?": answered with one tap; hidden without an answer; over = Renew', async () => {
    listing = { ...base, status: 'HIDDEN', ask: true };
    await show(<PropertyScreen id="l1" />);
    expect(screen.getByText('It is hidden until you answer.')).toBeTruthy();
    await tap('Yes, available');
    expect(sent.at(-1)?.path).toBe('/my-listings/l1/available');
    cleanup();
    listing = { ...base, status: 'EXPIRED', renew: true, liveUntil: at(-2) };
    await show(<PropertyScreen id="l1" />);
    await tap('Renew 60 days');
    expect(sent.at(-1)?.path).toBe('/my-listings/l1/renew');
    expect(screen.queryByRole('button', { name: 'Change price' })).toBeNull();
  });

  it('not approved: the reason stands there; sold: can be put up again', async () => {
    listing = { ...base, status: 'REJECTED', rejectReason: 'Photos are not clear' };
    await show(<PropertyScreen id="l1" />);
    expect(screen.getByText('Photos are not clear')).toBeTruthy();
    expect(buttons()).toEqual(['Put it right', 'Make a copy', 'Delete']);
    cleanup();
    listing = { ...base, status: 'SOLD', soldAt: at(-1) };
    await show(<PropertyScreen id="l1" />);
    expect(buttons()).toEqual(['Put it up again', 'Make a copy', 'Delete']);
  });

  it('My property: only tabs of what there is, the free places, and what waits for an answer on top', async () => {
    summary = { ...summary, ask: [{ ...base, ask: true }], renew: [{ ...base, renew: true }] };
    await show(<MyProperty />);
    expect(within(screen.getByRole('group', { name: 'Which property' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['All3', 'Live2', 'Sold / rented1']);
    expect(screen.getByText('2 of 3 free places in use')).toBeTruthy();
    // Asked and ending soon: once, the answer first.
    expect(screen.getAllByText('Still available?')).toHaveLength(1);
    expect(screen.queryByText('Time is almost over')).toBeNull();
  });

  it('on rent: rent and deposit change together, "rented" in place of "sold" (Phase 3.5)', async () => {
    listing = { ...base, purpose: 'RENT', price: 12_000, deposit: 30_000, tenants: ['FAMILY'] };
    await show(<PropertyScreen id="l1" />);
    expect(screen.getByText('Deposit ₹30,000')).toBeTruthy();
    expect(buttons()).toEqual(['Available', 'Offer in talks', 'Rented out', 'Change rent', 'Edit', 'Make a copy', 'Delete']);
    await tap('Change rent');
    const box = within(screen.getByRole('dialog'));
    fireEvent.change(box.getByLabelText('Deposit'), { target: { value: '' } });
    expect(box.getByRole<HTMLButtonElement>('button', { name: 'Save' }).disabled).toBe(true);
    fireEvent.change(box.getByLabelText('Deposit'), { target: { value: '25000' } });
    await tap('Save', box);
    expect(sent.at(-1)).toEqual({ path: '/my-listings/l1/price', body: { price: 12_000, deposit: 25_000 } });
    cleanup();
    listing = { ...listing, status: 'SOLD', soldAt: at(0) };
    await show(<PropertyScreen id="l1" />);
    expect(screen.getByRole('heading', { name: 'Rented' })).toBeTruthy();
    expect(screen.queryByText(/sold/i)).toBeNull();
  });
});
