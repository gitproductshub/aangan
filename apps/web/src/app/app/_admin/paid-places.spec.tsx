import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAID_PLACES } from '@aangan/validation';
import { en } from '../../../i18n/en';
import { location, renderWithPrefs } from '../../../test-utils';
import { type Member, MemberProvider } from '../member-context';
import type { AdRow } from './featured-types';
import { FeaturedScreen } from './FeaturedScreen';
import { PlacePrices } from './PlacePrices';

const t = en.promote.admin;
const admin: Member = { id: 'a', fullName: 'Admin', email: 'a@example.com', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20 };
const places = (price = 199) => Object.fromEntries(PAID_PLACES.map((what) => [what, { what, price: what === 'SHOP' ? price : 199, days: what === 'EVENT' ? null : 7, on: true }]));
const ad: AdRow = { id: 'b1', of: 'BANNER', kind: 'VENDOR', title: 'Paint your home', text: 'Ten percent off', by: null, city: null, place: null, price: null, startsAt: null, endsAt: null, link: '/vendors/s1', photo: { big: '/big.webp', small: '/small.webp' }, askedAt: '2026-12-30T04:30:00.000Z', owner: { id: 'v1', fullName: 'Jignesh Parmar', role: 'VENDOR', company: null }, until: null, checked: false };
const spot = { id: 's1', listing: null, project: null, person: { of: 'SHOP', name: 'Parmar Paints', city: 'Junagadh', photo: null }, owner: ad.owner, open: true, until: new Date(Date.now() + 5 * 86_400_000).toISOString(), since: '2026-12-30T04:30:00.000Z', paid: true, checked: false };
let now: ReturnType<typeof places>;
let sent: { path: string; body: unknown }[];
const page = (items: unknown[]) => ({ items, total: items.length, nextCursor: null });
const show = async (screenOf: React.ReactElement) => {
  renderWithPrefs(<MemberProvider value={admin}>{screenOf}</MemberProvider>);
  await act(async () => {});
};
const tap = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
  await act(async () => {});
};

describe('Super Admin: paid places and the ads of members (Phase 11.9)', () => {
  beforeEach(() => {
    now = places();
    sent = [];
    window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      const path = url.replace('/api/v1', '');
      if (init?.method === 'POST') {
        sent.push({ path, body: init.body ? JSON.parse(String(init.body)) : null });
        return new Response(null, { status: 204 });
      }
      if (path === '/admin/places') return new Response(JSON.stringify({ places: now, defaults: places() }));
      if (path.startsWith('/admin/ads/numbers')) return new Response(JSON.stringify({ asked: 2, yes: 0 }));
      if (path.startsWith('/admin/ads')) return new Response(JSON.stringify(page([path.includes('yes') ? { ...ad, until: '2027-01-08T18:29:59.000Z' } : ad])));
      if (path.startsWith('/admin/featured?')) return new Response(JSON.stringify(page([spot])));
      return new Response(JSON.stringify({}));
    });
  });
  afterEach(() => {
    cleanup();
    location.search = '';
    vi.unstubAllGlobals();
  });

  it('a price is changed with a reason; a wrong number cannot be saved', async () => {
    await show(<PlacePrices tabs={null} />);
    expect((screen.getByText(en.promote.names.EVENT).closest('tr') as HTMLElement).textContent).toContain(t.day);
    await tap(/^Change.*: Featured shop/);
    const box = screen.getByRole('dialog');
    const save = () => within(box).getByRole('button', { name: en.security.save }) as HTMLButtonElement;
    fireEvent.change(within(box).getByLabelText(new RegExp(`^${en.admin.reason}`)), { target: { value: 'New price' } });
    expect(save().disabled).toBe(true);
    const price = within(box).getByLabelText(new RegExp(`^${t.price}`));
    fireEvent.change(price, { target: { value: '0' } });
    expect(save().disabled).toBe(true);
    fireEvent.change(price, { target: { value: '349' } });
    expect(save().disabled).toBe(false);
    fireEvent.click(save());
    await act(async () => {});
    expect(sent).toEqual([{ path: '/admin/places', body: { what: 'SHOP', price: 349, days: 7, on: true, reason: 'New price' } }]);
  });

  it('"Reset to default" names what goes back, and sends only that', async () => {
    now = places(349);
    await show(<PlacePrices tabs={null} />);
    await tap(en.reset.button);
    const box = screen.getByRole('dialog');
    expect(box.textContent).toContain('Featured shop: Price');
    fireEvent.change(within(box).getByLabelText(new RegExp(`^${en.admin.reason}`)), { target: { value: 'Back again' } });
    fireEvent.click(within(box).getByRole('button', { name: en.reset.button }));
    await act(async () => {});
    expect(sent).toEqual([{ path: '/admin/places', body: { what: 'SHOP', price: 199, days: 7, on: true, reason: 'Back again' } }]);
  });

  it('a shop that paid stands in the list of Featured; the ads wait in their own tab: look, yes, no with a reason', async () => {
    await show(<FeaturedScreen />);
    expect((screen.getByText('Parmar Paints').closest('tr') as HTMLElement).textContent).toContain(t.paidPlace);
    await tap(`${en.featured.tabs.ads} (2)`);
    await tap(`${t.look}: Paint your home`);
    const card = screen.getByRole('dialog', { name: 'Paint your home' });
    expect(card.textContent).toContain('Ten percent off');
    expect(card.textContent).toContain('/vendors/s1');
    fireEvent.click(within(card).getByRole('button', { name: t.yes }));
    await act(async () => {});
    await tap(t.yes);
    expect(sent.pop()).toEqual({ path: '/admin/ads/banners/b1/yes', body: {} });
    await tap(`${t.no}: Paint your home`);
    expect((screen.getByRole('button', { name: t.no }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByRole('combobox', { name: /ready/i }), { target: { value: t.readyNo[0] } });
    await tap(t.no);
    expect(sent.pop()).toEqual({ path: '/admin/ads/banners/b1/no', body: { reason: t.readyNo[0] } });
  });
});
