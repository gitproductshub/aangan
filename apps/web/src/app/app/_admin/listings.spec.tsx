import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithPrefs } from '../../../test-utils';
import { type Member, MemberProvider } from '../member-context';
import { DashListings } from './DashListings';
import { ListingScreen } from './ListingScreen';
import { ListingSettings } from './ListingSettings';
import { ListingsScreen } from './ListingsScreen';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
const line = (n: number, status = 'WAITING') => ({
  id: `l${n}`, purpose: 'SELL', status, typeId: null, type: { en: 'Flat', hi: null, gu: null }, form: 'HOME', city: { en: 'Junagadh', hi: null, gu: null }, area: { en: 'Zanzarda Road', hi: null, gu: null },
  bhk: n, size: 1000, unit: 'SQFT', price: 4_500_000, cover: null, updatedAt: '2026-12-25T00:00:00Z', sentAt: '2026-12-24T00:00:00Z', liveUntil: null, confirmedAt: null, negotiating: false, soldAt: null, ask: false, hiddenFrom: null, renew: false,
  owner: { id: 'm1', fullName: 'Kiran Vyas', email: 'kiran.vyas@example.com', role: 'CUSTOMER', city: 'Junagadh', phone: '+919825012345' },
  files: [], amenities: [], description: null, rejectReason: null, approvedAt: null, address: null, pin: null, reports: 0, agreements: [], claims: [], helping: null,
});
const area = (n: number) => ({ id: `a${n}`, name: { en: `Area ${n}`, hi: null, gu: null }, n });
const numbers = {
  counts: { DRAFT: 0, WAITING: 2, LIVE: 9, HIDDEN: 0, EXPIRED: 4, REJECTED: 0, SOLD: 0 }, total: 15, reported: 1, purposes: { SELL: 9, RENT: 0 }, fresh: 3, oldestWaitingAt: new Date(Date.now() - 22 * 3_600_000).toISOString(),
  types: [{ id: 't1', name: { en: 'Flat', hi: null, gu: null }, n: 7 }], otherTypes: 2, areas: [area(5), area(2)], otherAreas: 2, newest: [1, 2, 3, 4, 5].map((n) => line(n)),
};
let sent: { path: string; body: unknown }[];
let admins = 0;
const show = async (ui: React.ReactElement, wide = false) => {
  window.matchMedia = vi.fn().mockImplementation(() => ({ matches: wide, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  const member: Member = { id: `admin-${++admins}`, fullName: 'Admin', email: 'a@example.com', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20 };
  renderWithPrefs(<MemberProvider value={member}>{ui}</MemberProvider>, { locale: 'en' });
  await act(async () => {});
};
const tap = async (name: string | RegExp, box: Pick<typeof screen, 'getByRole'> = screen, role = 'button') => {
  fireEvent.click(box.getByRole(role, { name }));
  await act(async () => {});
};
let reports: unknown[] = [];
const START = { show: 'WAITING', purpose: null, typeId: null, areaId: null, late: false } as const;

describe('Super Admin > Listings (Phase 3.4)', () => {
  beforeEach(() => {
    sent = [];
    reports = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const path = String(url).replace('/api/v1/admin/listings', '');
      if (init?.method === 'POST') {
        sent.push({ path, body: JSON.parse(String(init.body)) });
        return new Response(JSON.stringify({ done: 2, skipped: 0 }));
      }
      return new Response(JSON.stringify(path.startsWith('/numbers') ? numbers : path === '/settings' ? { free: 5, videoMinutes: 4, perDay: { listings: 5, enquiries: 10 }, defaults: { free: 3, videoMinutes: 4, perDay: { listings: 5, enquiries: 10 } } } : path.startsWith('/l1') ? { ...line(1), reports } : path === '/l3' ? line(3, 'LIVE') : { items: [line(1), line(2), line(3, 'LIVE')], total: 3 }));
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('Home card: numbers open the filtered list; no Sell / Rent tabs for only one of them; phone = three tabs', async () => {
    await show(<DashListings wide />, true);
    expect(screen.getByText('9 live now, 15 in total')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Waiting for approval/ }).getAttribute('href')).toBe('/app/listings?show=WAITING');
    expect(screen.getByText('Oldest 22 hours')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Reported/ }).getAttribute('href')).toBe('/app/listings?show=REPORTED');
    expect(screen.getByRole('link', { name: /^Flat/ }).getAttribute('href')).toBe('/app/listings?show=LIVE&type=t1');
    expect(screen.getByRole('link', { name: /Other areas/ }).getAttribute('href')).toBe('/app/listings?show=LIVE&area=other');
    expect(screen.getAllByRole('link', { name: /BHK Flat/ })).toHaveLength(5);
    expect(screen.queryByRole('group')).toBeNull();
    cleanup();
    await show(<DashListings wide={false} />);
    expect(screen.getAllByRole('link', { name: /BHK Flat/ })).toHaveLength(4);
    await tap('Top areas');
    expect(screen.queryByRole('link', { name: /BHK Flat/ })).toBeNull();
    expect(screen.getByRole('link', { name: /Area 5/ })).toBeTruthy();
  });

  it('queue: only what waits can be ticked; several approved with one question, not approved with one reason', async () => {
    await show(<ListingsScreen start={START} />);
    await tap('Select');
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
    await tap('Select all', screen, 'checkbox');
    expect(screen.getByText('2 selected')).toBeTruthy();
    await tap('Approve');
    await tap('Approve', within(screen.getByRole('dialog')));
    expect(sent).toEqual([{ path: '/together', body: { ids: ['l1', 'l2'], action: 'approve' } }]);
  });

  it('computer: a table with Review for what waits and View for the rest', async () => {
    await show(<ListingsScreen start={{ ...START, show: null }} />, true);
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Property', 'Owner', 'Price', 'Status', 'Sent', 'Action']);
    expect(screen.getAllByRole('link', { name: /^(Review|View): / }).map((a) => a.textContent)).toEqual(['Review', 'Review', 'View']);
  });

  it('one listing: owner in full, not approved only with a reason', async () => {
    await show(<ListingScreen id="l1" />);
    expect(screen.getByText('kiran.vyas@example.com')).toBeTruthy();
    expect(screen.getByText('+919825012345')).toBeTruthy();
    await tap('Reject');
    const card = within(screen.getByRole('dialog'));
    expect(card.getByRole<HTMLButtonElement>('button', { name: 'Reject' }).disabled).toBe(true);
    fireEvent.change(card.getByRole('textbox'), { target: { value: 'Photos are not clear' } });
    await tap('Reject', card);
    expect(sent).toEqual([{ path: '/l1/reject', body: { reason: 'Photos are not clear' } }]);
  });

  it('one that is Live: Super Admin puts it right, hides it or marks it sold himself; Featured has its own page (Phase 10.14)', async () => {
    await show(<ListingScreen id="l3" />);
    const box = within(screen.getByRole('region', { name: 'What you can do' }));
    expect(box.getByRole('link', { name: 'Put it right' }).getAttribute('href')).toBe('/app/listings/l3/correct');
    expect(box.getAllByRole('button').map((b) => b.textContent)).toEqual(['Mark as sold', 'End it today', 'Hide']);
    await tap('Hide', box);
    const card = within(screen.getByRole('dialog'));
    fireEvent.change(card.getByRole('textbox'), { target: { value: 'Somebody else says it is his' } });
    await tap('Hide', card);
    expect(sent).toEqual([{ path: '/l3/hide', body: { reason: 'Somebody else says it is his' } }]);
  });

  it('reports of members (Phase 3.8): who and why; "all fine" closes them after a question', async () => {
    reports = [{ id: 'r1', reason: 'SOLD', note: 'He told me on the phone', at: '2026-12-25T06:00:00Z', by: { id: 'm2', fullName: 'Meera Joshi', email: 'm@example.com', role: 'CUSTOMER', city: null } }];
    await show(<ListingScreen id="l1" />);
    expect(screen.getByText('It is already sold or rented')).toBeTruthy();
    expect(screen.getByText('He told me on the phone')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Said by Meera Joshi, 25/12/2026' }).getAttribute('href')).toBe('/app/members/m2');
    await tap('All fine, it stays');
    await tap('All fine, it stays', within(screen.getByRole('dialog')));
    expect(sent).toEqual([{ path: '/l1/reports-done', body: {} }]);
  });

  it('free listings: another number is checked; "Reset to default" shows what goes back', async () => {
    await show(<ListingSettings />);
    const save = (at = 0) => screen.getAllByRole<HTMLButtonElement>('button', { name: 'Save' })[at]!;
    expect(save().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Per customer'), { target: { value: 'other' } });
    fireEvent.change(screen.getByLabelText('Another number'), { target: { value: '51' } });
    expect(save().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Another number'), { target: { value: '7' } });
    expect(save().disabled).toBe(false);
    await tap('Reset to default');
    const card = within(screen.getByRole('dialog'));
    expect(card.getByText('3 listings')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'As it was' } });
    await tap('Reset to default', card);
    expect(sent).toEqual([{ path: '/settings', body: { free: 3, reason: 'As it was' } }]);
    // How long a video may be (owner, 25/12/2026): any whole number of 1 to 60; more than 4 says what that means.
    const video = screen.getByLabelText('Longest video');
    expect(screen.queryByRole('note')).toBeNull();
    fireEvent.change(video, { target: { value: '10' } });
    expect(screen.getByRole('note').textContent).toMatch(/50 MB at most/);
    fireEvent.change(video, { target: { value: 'other' } });
    fireEvent.change(screen.getAllByLabelText('Another number').at(-1)!, { target: { value: '61' } });
    expect(save(1).disabled).toBe(true);
    fireEvent.change(screen.getAllByLabelText('Another number').at(-1)!, { target: { value: '7' } });
    fireEvent.click(save(1));
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'As it was' } });
    await tap('Save', within(screen.getByRole('dialog')));
    expect(sent.at(-1)).toEqual({ path: '/settings/video', body: { minutes: 7, reason: 'As it was' } });
  });
});
