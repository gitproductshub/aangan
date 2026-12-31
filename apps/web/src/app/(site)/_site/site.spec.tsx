import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../../lib/api';
import { location, push, renderWithPrefs, replace } from '../../../test-utils';
import { PropertyTile } from '../../../components/property/PropertyTile';
import { ctaOf } from './ad-link';
import { AdBanner } from './AdBanner';
import { ContactCard } from './ContactCard';
import { HomeScreen } from './HomeScreen';
import { groupPins } from './map-pins';
import { ListScreen } from './ListScreen';
import { SpotCard } from './SpotCard';
import { SiteHeader } from './SiteHeader';
import { foundPath, mapPath, readSearch, searchPath } from './site-links';
import type { SiteAd, SiteLine } from './site-types';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
vi.mock('../../../components/Captcha', () => ({ Captcha: ({ onToken }: { onToken: (t: string) => void }) => <button type="button" onClick={() => onToken('tok')}>I am human</button> }));
const mocked = vi.mocked(api);

const FLAT = '01992000-0000-7000-8000-000000000101';
const LAND = '01992000-0000-7000-8000-000000000105';
const names = (en: string) => ({ en, hi: en, gu: en });
const types = [
  { id: FLAT, form: 'FLAT' as const, ...names('Flat') },
  { id: LAND, form: 'LAND' as const, ...names('Farm land') },
];
const line = { id: 'p1', purpose: 'SELL', typeId: FLAT, form: 'FLAT', type: names('Flat'), city: names('Junagadh'), area: names('Zanzarda Road'), size: 1250, unit: 'SQFT', price: 8_500_000, bhk: 3, cover: null, by: 'STAFF' } as unknown as SiteLine;

afterEach(cleanup);
beforeEach(() => {
  mocked.mockReset();
  push.mockReset();
  location.pathname = '/property/1';
});

describe('the ad banner on top of Home (owner, 28/12/2026)', () => {
  const ad = (n: number, more: Partial<SiteAd> = {}): SiteAd => ({ id: `ad${n}`, kind: 'BUILDER', title: `Ad number ${n}`, line: null, by: null, place: null, price: null, link: '/projects/7', photo: { big: `/big${n}`, small: `/small${n}` }, ...more });
  const active = (box: HTMLElement) => box.querySelector('[data-active="true"] h2')?.textContent;
  afterEach(() => vi.useRealTimers());

  it('without an ad only "Advertise your property here", to Contact, with nothing to change to', () => {
    const { container } = renderWithPrefs(<AdBanner ads={[]} />);
    expect(active(container)).toBe('Advertise your property here');
    expect(screen.getByRole('link', { name: 'Book this spot' }).getAttribute('href')).toBe('/about#contact');
    expect([screen.queryAllByRole('button').length, container.querySelector('img'), container.textContent?.includes('1 / 1')]).toEqual([0, null, false]);
  });

  it('the next one every 5 seconds, our own last; a bar or a swipe chooses; it waits while somebody is on it', () => {
    vi.useFakeTimers();
    const { container } = renderWithPrefs(<AdBanner ads={[ad(1), ad(2, { link: 'https://example.com' })]} />);
    const section = screen.getByRole('region', { name: 'Ad' });
    const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
    expect([active(container), container.querySelectorAll('img').length]).toEqual(['Ad number 1', 1]);
    wait(5000);
    expect([active(container), container.querySelectorAll('img').length]).toEqual(['Ad number 2', 2]);
    wait(5000);
    expect(active(container)).toBe('Advertise your property here');
    wait(5000);
    expect(active(container)).toBe('Ad number 1');
    fireEvent.click(screen.getByRole('button', { name: 'Ad 2' }));
    expect(active(container)).toBe('Ad number 2');
    const swipe = (from: number, to: number) => {
      fireEvent.touchStart(section, { touches: [{ clientX: from }] });
      fireEvent.touchEnd(section, { changedTouches: [{ clientX: to }] });
    };
    swipe(200, 180);
    expect(active(container)).toBe('Ad number 2');
    swipe(100, 200);
    expect(active(container)).toBe('Ad number 1');
    swipe(200, 100);
    fireEvent.mouseEnter(section);
    wait(20_000);
    expect(active(container)).toBe('Ad number 2');
  });

  it('shows only what was filled in; another website opens in a new tab and learns nothing', () => {
    const { container } = renderWithPrefs(<AdBanner ads={[ad(1, { link: 'https://example.com/a', by: 'Shanti Homes', price: '₹32 lakh' })]} />);
    const link = container.querySelector('[data-active="true"] a');
    expect([link?.textContent, link?.getAttribute('target'), link?.getAttribute('rel')]).toEqual(['See more', '_blank', 'noopener nofollow sponsored']);
    const text = container.querySelector('[data-active="true"]')?.textContent;
    for (const word of ['Ad · Builder', '1 / 2', 'SH', '₹32 lakh']) expect(text).toContain(word);
    expect(['/projects/7', '/property/7', '/properties?for=RENT', '/projects', '/brokers/7', '/about', 'https://a.b/property/1'].map(ctaOf)).toEqual(['project', 'property', 'list', 'list', 'profile', 'more', 'more']);
  });
});

describe('start page of the website', () => {
  it('shows the newest properties with their price and who listed them; without one the part is not there', () => {
    const { unmount } = renderWithPrefs(<HomeScreen initial={{ ads: [], featured: [], events: [], newest: [line], types }} />);
    const card = screen.getByRole('link', { name: /Zanzarda Road/ });
    expect(card.getAttribute('href')).toBe('/property/p1');
    expect(card.textContent).toContain('₹85 L');
    expect(card.textContent).toContain('Listed by Aangan');
    unmount();
    renderWithPrefs(<HomeScreen initial={{ ads: [], featured: [], events: [], newest: [], types }} />);
    expect(screen.queryByRole('heading', { name: 'New properties' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'See all' })).toBeNull();
  });

  it('a rent has its price for a month; a photo that does not come gives way to the picture of its kind', () => {
    const { container } = renderWithPrefs(<PropertyTile href="/property/p1" line={{ ...line, purpose: 'RENT', price: 35_000, cover: 'https://files.example/1.webp', by: null }} />);
    expect(container.textContent).toContain('₹35,000 / mo');
    expect(container.textContent).not.toContain('Listed by');
    fireEvent.error(container.querySelector('img') as Element);
    expect(container.querySelector('img')).toBeNull();
  });

  it('the search takes only what was chosen; land is not offered on rent, the budgets change with buy or rent', () => {
    renderWithPrefs(<HomeScreen initial={{ ads: [], featured: [], events: [], newest: [], types }} />);
    fireEvent.change(screen.getByLabelText('Property type'), { target: { value: LAND } });
    fireEvent.change(screen.getByLabelText('Budget'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(push).toHaveBeenLastCalledWith(`/properties?for=SELL&type=${LAND}&min=5000000&max=10000000`);
    fireEvent.click(screen.getByRole('button', { name: 'Rent' }));
    expect(screen.queryByRole('option', { name: 'Farm land' })).toBeNull();
    expect(screen.getByRole('option', { name: 'Under ₹10,000' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('City or area'), { target: { value: '  362001 ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(push).toHaveBeenLastCalledWith('/properties?for=RENT&q=362001');
    expect(searchPath({ purpose: 'SELL', near: 10 })).toBe('/properties?for=SELL&near=1');
  });

  it('the header: a visitor gets Register and Log in, a member "My panel"; a property belongs to "Properties"', () => {
    const { unmount, container } = renderWithPrefs(<SiteHeader loggedIn={false} />);
    expect(screen.getAllByRole('link', { name: 'Register' })[0]?.getAttribute('href')).toBe('/register');
    expect(screen.getAllByRole('link', { name: 'List property free' })[0]?.getAttribute('href')).toBe('/register');
    expect(container.querySelector('[aria-current=page]')?.textContent).toBe('Properties');
    unmount();
    renderWithPrefs(<SiteHeader loggedIn />);
    expect(screen.queryByRole('link', { name: 'Register' })).toBeNull();
    expect(screen.getAllByRole('link', { name: 'My panel' })[0]?.getAttribute('href')).toBe('/app');
    expect(screen.getAllByRole('link', { name: 'List property free' })[0]?.getAttribute('href')).toBe('/app/listings/add');
  });
});

describe('"Contact us"', () => {
  const none = { phone: null, whatsapp: null, opens: 10, closes: 19, days: [1, 2, 3, 4, 5, 6], answer: { URGENT: 2, NORMAL: 9 }, off: [] };
  const write = () => {
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Kiran Vyas' } });
    fireEvent.change(screen.getByLabelText('Phone number'), { target: { value: '9876543210' } });
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'I want to sell my shop.' } });
    fireEvent.click(screen.getByRole('button', { name: 'I am human' }));
  };

  it('Call, WhatsApp and the time only where Aangan has set its number', () => {
    const { unmount } = renderWithPrefs(<ContactCard initial={none} />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByText(/Support:/)).toBeNull();
    unmount();
    renderWithPrefs(<ContactCard initial={{ ...none, phone: '+919000000000', whatsapp: '+919000000001' }} />);
    expect(screen.getByRole('link', { name: 'Call' }).getAttribute('href')).toBe('tel:+919000000000');
    expect(screen.getByRole('link', { name: 'WhatsApp' }).getAttribute('href')).toBe('https://wa.me/919000000001');
    expect(screen.getAllByText(/^Support:/)).toHaveLength(2);
    cleanup();
    // Super Admin changed the hours (Phase 10.10).
    renderWithPrefs(<ContactCard initial={{ ...none, phone: '+919000000000', opens: 9, days: [0, 1, 2, 3, 4, 5, 6] }} />);
    expect(screen.getAllByText('Support: Every day, 9:00 AM to 7:00 PM')).toHaveLength(2);
  });

  it('a hint under a wrong field after leaving it; Send only when everything is right', () => {
    renderWithPrefs(<ContactCard initial={none} />);
    const send = screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    const name = screen.getByLabelText('Your name');
    fireEvent.change(name, { target: { value: 'R2' } });
    expect(screen.queryByText(/letters only/)).toBeNull();
    fireEvent.blur(name);
    expect(screen.getByText(/letters only/)).toBeTruthy();
    write();
    expect(screen.queryByText(/letters only/)).toBeNull();
    expect(send.disabled).toBe(false);
  });

  it('sends it once; a full day says so and keeps the words', async () => {
    mocked.mockResolvedValueOnce({ ok: false, status: 429, error: { code: 'MESSAGE_DAY_FULL' } } as never);
    renderWithPrefs(<ContactCard initial={none} />);
    write();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect((await screen.findAllByRole('alert')).length).toBe(1);
    expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('I want to sell my shop.');
    fireEvent.click(screen.getByRole('button', { name: 'I am human' }));
    mocked.mockResolvedValueOnce({ ok: true, status: 204 } as never);
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(screen.getByText('Your message has reached us')).toBeTruthy());
    expect(mocked).toHaveBeenLastCalledWith('/site/message', { method: 'POST', body: { name: 'Kiran Vyas', phone: '9876543210', text: 'I want to sell my shop.', captchaToken: 'tok' } });
  });
});

describe('address of a search', () => {
  it('goes there and back; what is not ours is left out', () => {
    const all = { purpose: 'RENT', q: 'Zanzarda 362001', type: FLAT, city: LAND, min: 5000, max: 20_000, more: { bhk: 2, tenants: 'FAMILY', road: true }, sort: 'CHEAP' } as const;
    const path = searchPath(all, { page: 3, after: FLAT });
    const back = readSearch(Object.fromEntries(new URL(path, 'http://x').searchParams));
    expect(back).toEqual({ search: { area: undefined, near: undefined, ...all }, at: { page: 3, after: FLAT, before: undefined } });
    const { search, at } = readSearch({ for: 'GIFT', type: "1' OR 1=1", min: '-5', max: 'x', bhk: '99', sort: 'OWNER', near: '3', page: '4', q: ['a', 'b'], ownerId: '1' });
    expect(searchPath(search, at)).toBe('/properties?for=SELL&q=a');
  });

  it('the question to the API has the place of the phone only for "near me", and never stands in the page address', () => {
    const near = { purpose: 'SELL', near: 5 } as const;
    expect(foundPath(near)).toBe('/site/properties?purpose=SELL');
    expect(foundPath(near, {}, { lat: 21.52, lng: 70.455 })).toBe('/site/properties?purpose=SELL&lat=21.52&lng=70.455&km=5&sort=NEAR');
    expect(foundPath({ purpose: 'SELL' }, { page: 2, before: FLAT })).toBe(`/site/properties?purpose=SELL&cursor=${FLAT}&back=1`);
    expect(searchPath(near)).toBe('/properties?for=SELL&near=5');
  });
});

describe('list of properties', () => {
  const found = { items: [line], total: 41, nextCursor: 'p1', types, city: null, area: null };
  const show = (more: Partial<Parameters<typeof ListScreen>[0]> = {}) => renderWithPrefs(<ListScreen search={{ purpose: 'SELL' }} at={{}} initial={found} {...more} />);

  it('how many there are, the cards, and the pages', () => {
    show({ at: { page: 2, after: 'p0' } });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('properties for Buy');
    expect(screen.getByText('41')).toBeTruthy();
    expect(screen.getByText('Page 2 of 3')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Previous' }).getAttribute('href')).toBe('/properties?for=SELL');
    expect(screen.getByRole('link', { name: 'Next' }).getAttribute('href')).toBe('/properties?for=SELL&page=3&after=p1');
  });

  it('kind, order and rent change the address; a kind that is never given on rent goes', () => {
    show({ search: { purpose: 'SELL', type: LAND, q: 'Baug', min: 500_000, more: { road: true } } });
    expect(screen.getByText('“Baug” · From ₹5 L · Road to the farm')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Flat' }));
    expect(replace).toHaveBeenLastCalledWith(`/properties?for=SELL&q=Baug&type=${FLAT}&min=500000`, { scroll: false });
    fireEvent.change(screen.getByLabelText('Sort'), { target: { value: 'CHEAP' } });
    expect(replace.mock.lastCall?.[0]).toContain('sort=CHEAP');
    fireEvent.click(screen.getByRole('button', { name: 'Rent' }));
    expect(replace).toHaveBeenLastCalledWith('/properties?for=RENT&q=Baug', { scroll: false });
  });

  it('nothing found: one line and a way out; no answer: try again', async () => {
    const { unmount } = show({ search: { purpose: 'SELL', q: 'zzz' }, initial: { ...found, items: [], total: 0 } });
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(replace).toHaveBeenLastCalledWith('/properties?for=SELL', { scroll: false });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Next' }).disabled).toBe(true);
    unmount();
    mocked.mockResolvedValueOnce({ ok: false, status: 0, error: { code: 'NETWORK' } } as never).mockResolvedValue({ ok: true, status: 200, data: found } as never);
    show({ initial: null });
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: /Zanzarda Road/ })).toBeTruthy();
  });

  it('"Near me" without a place: says so and shows all of them', async () => {
    show({ search: { purpose: 'SELL', near: 10 } });
    expect(await screen.findByText('Location is off, so we are showing all places.')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Zanzarda Road/ })).toBeTruthy();
  });
});

describe('map view', () => {
  const pin = (id: string, price = 4_500_000) => ({ id, purpose: 'SELL' as const, typeId: FLAT, form: 'FLAT' as const, type: line.type, area: line.area, city: line.city, bhk: 3, price });
  const spot = (lng: number, ...ids: string[]) => ({ lat: 21.525, lng, metres: 500, items: ids.map((id) => pin(id)) });

  it('its address, and the question without pages', () => {
    const { search, at } = readSearch({ for: 'RENT', view: 'map', bhk: '2' });
    expect(searchPath(search, at)).toBe('/properties?for=RENT&bhk=2&view=map');
    expect(mapPath(search)).toBe('/site/map?purpose=RENT&bhk=2');
    expect(foundPath(search)).toBe('/site/properties?purpose=RENT&bhk=2');
    expect(readSearch({ view: 'list' }).search.map).toBeUndefined();
  });

  it('places that lie on each other become one pin, far ones their own', () => {
    const [a, b, c] = [spot(70.455, 'a'), spot(70.46, 'b'), spot(70.5, 'c')];
    const at = (scale: number) => (s: { lng: number }) => ({ x: s.lng * scale, y: 0 });
    expect(groupPins([a, b, c], at(5000))).toEqual([[a, b], [c]]);
    expect(groupPins([a, b, c], at(50_000))).toEqual([[a], [b], [c]]);
    expect(groupPins([], at(1))).toEqual([]);
  });

  it('several in one place: a card with each of them; Escape closes it', () => {
    const close = vi.fn();
    renderWithPrefs(<SpotCard items={[pin('a'), pin('b', 5_100_000)]} onClose={close} />);
    expect(screen.getByRole('dialog', { name: '2 properties' })).toBeTruthy();
    expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/property/a', '/property/b']);
    expect(screen.getByText('₹51 L')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(close).toHaveBeenCalled();
  });
});
