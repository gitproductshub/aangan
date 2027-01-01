import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../../../i18n/en';
import { push, renderWithPrefs } from '../../../test-utils';
import { type Member, MemberProvider } from '../member-context';
import type { MyPlace, MyPlaces } from './promote-types';
import { PromoteScreen } from './PromoteScreen';

vi.mock('../../../lib/shrink', () => ({ smallPhoto: async (file: Blob) => file }));
const t = en.promote;
const three = (text: string) => ({ en: text, hi: text, gu: text });
const vendor: Member = { id: 'v', fullName: 'Jignesh Parmar', email: 'v@example.com', role: 'VENDOR', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 };
const OFFERS: MyPlaces['offers'] = [
  { what: 'PROPERTY', price: 199, days: 7, ready: true, full: false },
  { what: 'SHOP', price: 299, days: 30, ready: true, full: false },
  { what: 'BANNER', price: 499, days: 7, ready: true, full: false },
  { what: 'EVENT', price: 299, days: null, ready: true, full: false },
];
const banner = (state: MyPlace['state'], more: Partial<MyPlace> = {}): MyPlace => ({ what: 'BANNER', ref: 'b1', name: three('Paint your home'), photo: '/b1.webp', state, until: null, bill: null, reason: null, ad: { title: 'Paint your home', line: null, place: null, price: null, link: '/vendors/s1' }, ...more });
let view: MyPlaces;
let payOpen: boolean;
let refused: Record<string, string>;
let sent: { path: string; body: unknown }[];

const show = async () => {
  renderWithPrefs(<MemberProvider value={vendor}><PromoteScreen /></MemberProvider>);
  await act(async () => {});
};
const tap = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
  await act(async () => {});
};

describe('"Promote" (P1 Banner, P6 "Featured promotion"; Phase 11.9)', () => {
  beforeEach(() => {
    view = { locked: false, offers: OFFERS, mine: [] };
    payOpen = true;
    refused = {};
    sent = [];
    push.mockClear();
    window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      const path = url.replace('/api/v1', '');
      if (init?.method === 'POST') {
        sent.push({ path, body: init.body ? JSON.parse(String(init.body)) : null });
        return refused[path] ? new Response(JSON.stringify({ code: refused[path] }), { status: 409 }) : new Response(JSON.stringify({ id: 'bill1' }), { status: 201 });
      }
      if (path === '/my-places') return new Response(JSON.stringify(view));
      if (path === '/my-places/links') return new Response(JSON.stringify({ items: [{ link: '/vendors/s1', of: 'PAGE', name: three('Parmar Paints') }] }));
      if (path === '/my-bills/now') return new Response(JSON.stringify({ open: payOpen, waiting: null }));
      if (path.startsWith('/my-listings')) return new Response(JSON.stringify({ items: [{ id: 'l1', purpose: 'SELL', status: 'LIVE', type: three('Flat'), form: 'FLAT', city: three('Junagadh'), area: null, bhk: 3, size: null, unit: null, price: 1, cover: null }], total: 1, nextCursor: null }));
      return new Response(JSON.stringify([]));
    });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('the shop: one tap makes the bill and opens its payment; no place yet, so no list of his own', async () => {
    await show();
    expect(screen.queryByRole('heading', { name: t.mine })).toBeNull();
    const card = screen.getByRole('heading', { name: t.names.SHOP }).closest('article') as HTMLElement;
    expect(card.textContent).toContain('₹299 30 days');
    fireEvent.click(within(card).getByRole('button', { name: t.take.SHOP }));
    await act(async () => {});
    expect(sent).toEqual([{ path: '/my-bills/place', body: { what: 'SHOP' } }]);
    expect(push).toHaveBeenCalledWith('/app/plan/bill1');
  });

  it('a property is chosen first; what the server refuses is said in words', async () => {
    refused['/my-bills/place'] = 'PAY_WAITS';
    await show();
    await tap(t.take.PROPERTY);
    await tap(/^3 BHK Flat/);
    expect(sent).toEqual([{ path: '/my-bills/place', body: { what: 'PROPERTY', ref: 'l1' } }]);
    expect(within(screen.getByRole('dialog')).getByRole('alert').textContent).toBe('We are still checking your last payment.');
    expect(push).not.toHaveBeenCalled();
  });

  it('in the demo everything is only to look at, with the way to the plans', async () => {
    view = { ...view, locked: true };
    await show();
    expect(screen.getByRole('link', { name: t.toPlans }).getAttribute('href')).toBe('/app/plan');
    expect(screen.queryAllByRole('button')).toEqual([]);
    expect(screen.getAllByText('₹299').length).toBe(2);
  });

  it('payments not open: nothing to buy, a banner can still be asked for; a full place and an empty shop say why', async () => {
    payOpen = false;
    view = { ...view, offers: [{ ...OFFERS[1]!, ready: false }, OFFERS[2]!, { ...OFFERS[0]!, full: true }] };
    await show();
    expect(screen.getByText(en.pay.soon)).toBeTruthy();
    expect(screen.getByText(t.page.SHOP)).toBeTruthy();
    expect(screen.getByText(t.full)).toBeTruthy();
    expect(screen.getByRole('button', { name: t.take.BANNER })).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.take.PROPERTY })).toBeNull();
  });

  it('his banner: after the yes he pays; before it he can change it; deleting asks first and can be undone', async () => {
    view = { ...view, mine: [banner('PAY')] };
    await show();
    await tap(/^Pay ₹499: Paint your home/);
    expect(sent.pop()).toEqual({ path: '/my-bills/place', body: { what: 'BANNER', ref: 'b1' } });
    cleanup();
    view = { ...view, mine: [banner('NO', { reason: 'The photo is not clear.' })] };
    await show();
    expect(screen.getByText('The photo is not clear.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Pay/ })).toBeNull();
    await tap(/^Change: Paint/);
    const send = screen.getByRole('button', { name: t.form.send }) as HTMLButtonElement;
    expect(send.disabled).toBe(false);
    fireEvent.change(screen.getByLabelText(/^Title|^First line|^Words/), { target: { value: 'Paint it all' } });
    fireEvent.click(send);
    await act(async () => {});
    expect(sent.pop()).toEqual({ path: '/my-places/banners/b1', body: { title: 'Paint it all', line: null, place: null, price: null, link: '/vendors/s1' } });
    await tap(/^Delete: Paint/);
    expect(screen.getByText(t.removeSub)).toBeTruthy();
    await tap(t.remove);
    expect(sent.pop()).toEqual({ path: '/my-places/banners/b1/remove', body: {} });
    await tap(en.common.undo);
    expect(sent.pop()).toEqual({ path: '/my-places/banners/b1/restore', body: {} });
  });

  it('an event needs its words and days that are not over', async () => {
    await show();
    await tap(t.take.EVENT);
    const send = screen.getByRole('button', { name: t.form.send }) as HTMLButtonElement;
    const box = screen.getByRole('dialog');
    const set = (label: RegExp, value: string) => fireEvent.change(within(box).getByLabelText(label), { target: { value } });
    set(/^What it says|^Title|^First line/, 'Free colour advice');
    set(new RegExp(`^${en.events.about}`), 'Come and choose your colours.');
    set(new RegExp(`^${en.events.firstDay}`), '01/01/2020');
    set(new RegExp(`^${en.events.lastDay}`), '02/01/2020');
    expect(send.disabled).toBe(true);
    set(new RegExp(`^${en.events.firstDay}`), '01/03/2090');
    set(new RegExp(`^${en.events.lastDay}`), '02/03/2090');
    expect(send.disabled).toBe(false);
    fireEvent.click(send);
    await act(async () => {});
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ path: '/my-places/events', body: { kind: 'OFFER', title: 'Free colour advice', cityId: null, place: null, link: null } });
  });

  it('on a phone: lines; a tap says what it is and takes it', async () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    view = { ...view, mine: [banner('RUNS', { until: '2027-01-08T18:29:59.000Z' })] };
    await show();
    await tap(/Featured shop/);
    const card = screen.getByRole('dialog', { name: t.names.SHOP });
    expect(card.textContent).toContain(t.where.SHOP);
    await tap(t.take.SHOP);
    await waitFor(() => expect(push).toHaveBeenCalledWith('/app/plan/bill1'));
  });
});
