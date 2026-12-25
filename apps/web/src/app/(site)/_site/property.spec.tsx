import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../../lib/api';
import { renderWithPrefs } from '../../../test-utils';
import { takeTap } from '../../app/_agreement/then';
import { PropertyScreen } from './PropertyScreen';
import type { SiteProperty } from './site-types';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
vi.mock('next/dynamic', () => ({ default: () => () => null }));
const mocked = vi.mocked(api);
const names = (en: string) => ({ en, hi: en, gu: en });
const photo = (n: number) => ({ id: `f${n}`, kind: 'PHOTO', name: null, url: `/big-${n}`, small: `/small-${n}`, width: 1600, height: 1000 });
const film = { id: 'v', kind: 'VIDEO', name: null, url: '/film', small: null };
const one = {
  id: 'p1', purpose: 'SELL', sold: false, typeId: '01992000-0000-7000-8000-000000000101', form: 'FLAT', type: names('Flat'), city: names('Junagadh'), area: names('Zanzarda Road'), size: 1250, unit: 'SQFT', price: 4_500_000, deposit: null, bhk: 3,
  cover: '/small-1', by: 'BROKER', confirmedAt: new Date(Date.now() - 3 * 86_400_000).toISOString(), negotiating: false, tenants: [], furnishing: null, files: [photo(1), photo(2), photo(3), photo(4), film], near: null, prices: [], like: [],
  amenities: ['CCTV'], water: [], floor: 2, description: 'A bright flat.',
} as unknown as SiteProperty;
const page = (more: Partial<SiteProperty> = {}, loggedIn = false) => renderWithPrefs(<PropertyScreen id="p1" initial={{ ...one, ...more }} loggedIn={loggedIn} />);

afterEach(cleanup);
beforeEach(() => mocked.mockReset());

describe('page of one property on the website', () => {
  it('what it is, the price, the last confirmation, details; who listed it only as a role; every way to him goes through the login', () => {
    page();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('3 BHK Flat, Zanzarda Road');
    for (const text of ['₹45 L', 'Listed by Broker', 'Last confirmed 3 days ago', 'CCTV', 'A bright flat.', 'Name and number after you log in']) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByText(/Aangan is not responsible for any payment/)).toBeTruthy();
    for (const name of ['Call', 'WhatsApp', 'Send enquiry', '♡ Save', 'Report this listing']) expect(screen.getByRole('link', { name }).getAttribute('href')).toBe('/app/find/p1');
    const share = new URL(screen.getByRole('link', { name: 'Share' }).getAttribute('href') ?? '');
    expect(share.searchParams.get('text')).toContain(`${window.location.origin}/property/p1`);
    expect(screen.queryByText('Price history')).toBeNull();
    expect(screen.queryByText('Similar properties')).toBeNull();
  });

  it('photos: two small ones and the video; "+1" for the rest; the card goes on by a swipe and gets bigger by a tap', () => {
    page();
    expect(screen.getAllByRole('button', { name: /^Photo \d$/ })).toHaveLength(6);
    expect(screen.getByText('+1')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Photo 3' }).at(-1) as Element);
    const card = within(screen.getByRole('dialog', { name: 'Photo 3' }));
    const big = () => screen.getByRole('dialog').querySelector('img') as Element;
    const swipe = (from: number, to: number) => {
      fireEvent.touchStart(big(), { touches: [{ clientX: from }] });
      fireEvent.touchEnd(big(), { changedTouches: [{ clientX: to }] });
    };
    swipe(200, 190);
    expect(card.getByText('3 / 4')).toBeTruthy();
    swipe(200, 80);
    expect(card.getByText('4 / 4')).toBeTruthy();
    swipe(200, 80);
    expect(card.getByText('4 / 4')).toBeTruthy();
    fireEvent.click(big());
    expect(card.getByRole('button', { name: 'Make smaller' }).getAttribute('aria-pressed')).toBe('true');
    // Big: the finger moves the photo, it does not go on.
    swipe(80, 200);
    expect(card.getByText('4 / 4')).toBeTruthy();
    fireEvent.click(card.getByRole('button', { name: 'Make smaller' }));
    swipe(80, 200);
    expect(card.getByText('3 / 4')).toBeTruthy();
  });

  it('the video plays in the big place; without photos and video there is no empty box', () => {
    const { container, unmount } = page();
    fireEvent.click(screen.getByRole('button', { name: 'Video' }));
    expect(container.querySelector('video')?.getAttribute('src')).toBe('/film');
    unmount();
    page({ files: [] });
    expect(screen.queryByRole('button', { name: /Photo|Video/ })).toBeNull();
  });

  it('price history: the oldest first', () => {
    page({ prices: [{ price: 4_700_000, at: '2026-10-01T06:00:00Z' }, { price: 4_500_000, at: '2026-11-02T06:00:00Z' }] });
    const rows = within(screen.getByRole('heading', { name: 'Price history' }).closest('section') as HTMLElement).getAllByRole('listitem');
    expect(rows.map((r) => r.textContent)).toEqual(['Listed01/10/2026₹47 L', 'Now02/11/2026₹45 L']);
  });

  it('sold: it says so, nobody can be asked any more, and others like it stand below', () => {
    page({ sold: true, like: [{ ...one, id: 'p2' }] });
    expect(screen.getByText('Sold')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'This one is sold' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Call' })).toBeNull();
    expect(screen.queryByText(/confirmed/i)).toBeNull();
    expect(within(screen.getByRole('region', { name: 'Similar properties' })).getByRole('link').getAttribute('href')).toBe('/property/p2');
  });

  it('the server was asleep: the browser asks; "not open any more" when it is gone', async () => {
    mocked.mockResolvedValueOnce({ ok: false, status: 404, error: { code: 'LISTING_GONE' } } as never);
    renderWithPrefs(<PropertyScreen id="p1" initial={null} loggedIn={false} />);
    expect((await screen.findByRole('link', { name: 'See properties' })).getAttribute('href')).toBe('/properties');
    expect(mocked).toHaveBeenCalledWith('/site/properties/p1');
    cleanup();
    mocked.mockResolvedValueOnce({ ok: true, status: 200, data: one } as never);
    renderWithPrefs(<PropertyScreen id="p1" initial={null} loggedIn={false} />);
    await waitFor(() => expect(screen.getByText('₹45 L')).toBeTruthy());
  });

  it('what was tapped is remembered for the panel; a visitor is asked nothing', () => {
    page();
    const link = screen.getByRole('link', { name: 'Call' });
    link.addEventListener('click', (e) => e.preventDefault());
    fireEvent.click(link);
    expect([takeTap('p2'), takeTap('p1')]).toEqual([null, null]);
    fireEvent.click(link);
    expect([takeTap('p1'), takeTap('p1')]).toEqual(['number', null]);
    expect(mocked).not.toHaveBeenCalled();
  });

  describe('a customer who is logged in', () => {
    const answer = (role: string, own: object) =>
      mocked.mockImplementation(async (path) => (path === '/auth/session' ? { ok: true, data: { member: { role } } } : path === '/properties/p1' ? { ok: true, data: { saved: false, mine: false, asked: null, ...own } } : { ok: true, data: null }) as never);
    const posts = () => mocked.mock.calls.filter(([, init]) => init?.method === 'POST').map(([path, init]) => [path, init?.body]);

    it('saves here; the property counts as looked at', async () => {
      answer('CUSTOMER', {});
      page({}, true);
      expect(screen.queryByText('Name and number after you log in')).toBeNull();
      fireEvent.click(await screen.findByRole('button', { name: '♡ Save' }));
      await waitFor(() => expect(posts()).toEqual([['/properties/p1/seen', {}], ['/properties/p1/save', { on: true }]]));
      expect((await screen.findByRole('button', { name: '♥ Saved' })).getAttribute('aria-pressed')).toBe('true');
    });

    it('asked before: the number is open; his own: only the way to it', async () => {
      answer('CUSTOMER', { asked: 'e1' });
      page({}, true);
      expect(await screen.findByText('You have asked. The number is open for you.')).toBeTruthy();
      expect(screen.getByRole('link', { name: 'Show the number' })).toBeTruthy();
      cleanup();
      mocked.mockClear();
      answer('CUSTOMER', { mine: true });
      page({}, true);
      expect((await screen.findByRole('link', { name: 'Open in My property' })).getAttribute('href')).toBe('/app/listings/p1');
      expect(screen.queryByRole('link', { name: 'Call' })).toBeNull();
      expect(posts()).toEqual([]);
    });

    it('another role: the page stays as everybody sees it', async () => {
      answer('BROKER', {});
      page({}, true);
      await waitFor(() => expect(mocked).toHaveBeenCalledTimes(1));
      expect(screen.getByRole('link', { name: '♡ Save' })).toBeTruthy();
    });
  });
});
