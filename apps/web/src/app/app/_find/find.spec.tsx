import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../../lib/api';
import { renderWithPrefs } from '../../../test-utils';
import { type Member, MemberProvider } from '../member-context';
import { findPath, noWish, type OpenLine, withPurpose, withType } from './find-types';
import { FindScreen } from './FindScreen';
import { rememberTap } from '../_agreement/then';
import { FoundPage } from './FoundPage';
import { startFind } from './kept';
import { SavedScreen } from './SavedScreen';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('next/dynamic', () => ({ default: () => () => null }));
const mocked = vi.mocked(api);
const CITY = 'c-1';
const entry = (id: string, en: string, form: string | null = null) => ({ id, en, hi: null, gu: null, form });
const TYPES = [entry('t-flat', 'Flat', 'FLAT'), entry('t-farm', 'Farm land', 'FARM')];
const line: OpenLine = {
  id: 'l1', purpose: 'SELL', sold: false, typeId: 't-flat', type: entry('', 'Flat'), form: 'FLAT', city: entry('', 'Junagadh'), area: entry('', 'Zanzarda Road'), bhk: 3, size: 1250, unit: 'SQFT', price: 4_500_000,
  deposit: null, furnishing: null, tenants: [], cover: null, confirmedAt: new Date(Date.now() - 2 * 86_400_000 - 1000).toISOString(), negotiating: false, saved: false, mine: false, by: 'CUSTOMER',
};
let page: object;
let items: OpenLine[];
let asked: string[];
let sent: { path: string; body: unknown }[];
let n = 0;
const show = async (ui: React.ReactElement) => {
  // Another member every time: what one kept is not for the next.
  const member: Member = { id: `c${++n}`, fullName: 'Kiran Vyas', email: 'kiran@example.com', role: 'CUSTOMER', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 };
  const all = <MemberProvider value={member}>{ui}</MemberProvider>;
  renderWithPrefs(all, { locale: 'en' });
  await act(async () => {});
};
const tap = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
  await act(async () => {});
};
const pick = async (label: string, value: string) => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
  await act(async () => {});
};
const last = () => asked.filter((p) => p.startsWith('/properties?')).at(-1);

describe('finding a property (Phase 3.6)', () => {
  beforeEach(() => {
    items = [line];
    asked = [];
    sent = [];
    page = { ...line, asked: null, prices: [], files: [], near: { lat: 21.525, lng: 70.46, metres: 500 }, like: [{ ...line, id: 'l2', price: 5_000_000 }], floor: 2, floors: 4, amenities: [], water: [], description: 'Quiet street' };
    mocked.mockImplementation(async (path, init) => {
      if (init?.method === 'POST') {
        sent.push({ path, body: init.body });
        return { ok: true, data: undefined as never };
      }
      asked.push(path);
      const data = path === '/lists/PROPERTY' ? TYPES : path === '/lists/CITY' ? [entry(CITY, 'Junagadh')] : path.startsWith('/lists/AREA') ? [entry('a-1', 'Moti Baug')] : path === '/customer/start' ? { city: 'junagadh' } : /^\/properties\/(saved|seen)?\??|^\/properties\?/.test(path) && !path.startsWith('/properties/l') ? { items, total: items.length } : page;
      return { ok: true, data: data as never };
    });
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  it('what fits together: a kind takes its filters with it, rent another budget, only what is asked goes to the server', () => {
    const flat = { ...withType(noWish('SELL'), TYPES[0] as never), min: 1_000_000, more: { bhk: 2 } };
    expect(withType(flat, TYPES[1] as never).more).toEqual({});
    expect(withPurpose(flat, 'RENT')).toMatchObject({ typeId: 't-flat', min: null, more: { bhk: 2 } });
    // Farm land is only sold.
    expect(withPurpose(withType(noWish('SELL'), TYPES[1] as never), 'RENT').typeId).toBeNull();
    expect(findPath(noWish('RENT'))).toBe('/properties?purpose=RENT');
    expect(findPath({ ...flat, more: { tenants: 'FAMILY', road: true }, sort: 'CHEAP' })).toBe('/properties?purpose=SELL&typeId=t-flat&min=1000000&tenant=FAMILY&road=1&sort=CHEAP');
  });

  it('starts in the own city; kind, area, budget, more, order; the filters can be taken off again', async () => {
    await show(<FindScreen purpose="SELL" />);
    expect(asked.filter((p) => p.startsWith('/properties?'))).toEqual([`/properties?purpose=SELL&cityId=${CITY}&limit=20`]);
    expect(screen.getByText('Found: 1')).toBeTruthy();
    // The card of the website: the same words on it.
    const card = screen.getByRole('link', { name: /3 BHK Flat, Zanzarda Road/ });
    expect(card.getAttribute('href')).toBe('/app/find/l1');
    for (const text of ['For sale', '₹45 L', 'Zanzarda Road, Junagadh', '3 BHK · 1,250 sq ft', 'Listed by Customer']) expect(within(card).getByText(text)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull();
    await tap('Flat');
    await pick('Area', 'a-1');
    await pick('Price from', '3000000');
    // Never "up to" less than "from".
    expect([...screen.getByLabelText<HTMLSelectElement>('Price up to').options].map((o) => o.value).slice(0, 2)).toEqual(['ALL', '5000000']);
    await tap('More filters');
    await tap('4 BHK or more');
    await pick('Order', 'DEAR');
    expect(last()).toBe(`/properties?purpose=SELL&cityId=${CITY}&areaId=a-1&typeId=t-flat&min=3000000&bhk=4&sort=DEAR&limit=20`);
    expect(screen.getByRole('button', { name: 'More filters (1)' })).toBeTruthy();
    items = [];
    await tap('Clear filters');
    expect(last()).toBe(`/properties?purpose=SELL&cityId=${CITY}&sort=DEAR&limit=20`);
    expect(screen.getByText('Nothing found')).toBeTruthy();
  });

  it('words are searched a moment after the last letter, from two letters on', async () => {
    await show(<FindScreen purpose="RENT" />);
    vi.useFakeTimers();
    const box = screen.getByRole('searchbox', { name: 'Search an area or road' });
    for (const text of ['z', 'za', 'zan']) fireEvent.change(box, { target: { value: text } });
    const before = asked.length;
    await act(async () => void (await vi.advanceTimersByTimeAsync(400)));
    expect(asked.slice(before)).toEqual([`/properties?purpose=RENT&q=zan&cityId=${CITY}&limit=20`]);
  });

  it('the heart saves at once and goes back when the server says no', async () => {
    await show(<FindScreen purpose="SELL" />);
    const heart = () => screen.getByRole('button', { name: 'Save: 3 BHK Flat, Zanzarda Road' });
    await tap('Save: 3 BHK Flat, Zanzarda Road');
    expect(sent).toEqual([{ path: '/properties/l1/save', body: { on: true } }]);
    expect(heart().getAttribute('aria-pressed')).toBe('true');
    mocked.mockResolvedValueOnce({ ok: false, status: 404, error: { code: 'LISTING_GONE' } } as never);
    await tap('Save: 3 BHK Flat, Zanzarda Road');
    expect(heart().getAttribute('aria-pressed')).toBe('true');
  });

  it('one property: all about it, about where it is, looked at, others like it; sold and the own one say so', async () => {
    await show(<FoundPage id="l1" />);
    expect(screen.getByRole('heading', { name: '3 BHK Flat, Zanzarda Road' })).toBeTruthy();
    for (const text of ['₹45 L', 'Last confirmed 2 days ago', 'Quiet street']) expect(screen.getByText(text)).toBeTruthy();
    for (const name of ['Call', 'WhatsApp', 'Send enquiry', 'Book a visit', '♡ Save', 'Report this listing']) expect(screen.getByRole('button', { name })).toBeTruthy();
    expect(screen.getByText('Somewhere in this circle. The exact place is not shown.')).toBeTruthy();
    expect(sent).toEqual([{ path: '/properties/l1/seen', body: {} }]);
    expect(within(screen.getByRole('region', { name: 'Similar properties' })).getByRole('link').getAttribute('href')).toBe('/app/find/l2');
    cleanup();
    page = { ...page, sold: true };
    await show(<FoundPage id="l1" />);
    expect(screen.getByRole('heading', { name: 'This one is sold' })).toBeTruthy();
    cleanup();
    sent = [];
    page = { ...page, sold: false, mine: true };
    await show(<FoundPage id="l1" />);
    expect(screen.getByRole('link', { name: 'Open in My property' }).getAttribute('href')).toBe('/app/listings/l1');
    expect(screen.queryByRole('button', { name: '♡ Save' })).toBeNull();
    expect(sent).toEqual([]);
    cleanup();
    mocked.mockResolvedValue({ ok: false, status: 404, error: { code: 'LISTING_GONE' } } as never);
    await show(<FoundPage id="l1" />);
    expect(screen.getByText('This property is not open any more')).toBeTruthy();
  });

  it('tapped on the website before the login: the number card, the report or the heart goes on by itself, once', async () => {
    page = { ...page, asked: null };
    rememberTap('l1', 'number');
    await show(<FoundPage id="l1" />);
    expect(screen.getByRole('dialog', { name: 'Contact the owner' })).toBeTruthy();
    cleanup();
    await show(<FoundPage id="l1" />);
    expect(screen.queryByRole('dialog')).toBeNull();
    cleanup();
    rememberTap('l1', 'report');
    await show(<FoundPage id="l1" />);
    expect(screen.getByRole('dialog')).toBeTruthy();
    cleanup();
    sent = [];
    rememberTap('l1', 'save');
    await show(<FoundPage id="l1" />);
    expect(sent).toContainEqual({ path: '/properties/l1/save', body: { on: true } });
    expect(screen.getByRole('button', { name: '♥ Saved' })).toBeTruthy();
  });

  it('saved ones and the ones looked at; an empty list says what to do', async () => {
    await show(<SavedScreen />);
    expect(asked.at(-1)).toBe('/properties/saved?limit=20');
    items = [];
    await tap('Recently viewed');
    expect(asked.at(-1)).toBe('/properties/seen?limit=20');
    expect(screen.getByText('Nothing viewed yet')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Search property' }).getAttribute('href')).toBe('/app/find');
    startFind('RENT');
  });

  it('near me: the place of the phone (about 100 metres), nearest first, further away or off again; no place = one line says why (Phase 3.10)', async () => {
    let answer: (at: object) => void = () => undefined;
    let refuse: (e: object) => void = () => undefined;
    const geolocation = { watchPosition: (ok: typeof answer, no: typeof refuse) => ((answer = ok), (refuse = no), 1), clearWatch: vi.fn() };
    vi.stubGlobal('navigator', Object.assign(Object.create(window.navigator), { geolocation }));
    items = [{ ...line, away: 2.6 }];
    await show(<FindScreen purpose="SELL" />);
    await tap('Near me');
    await act(async () => refuse({ code: 1 }));
    expect(screen.getByText('Allow "Location" in your browser first.')).toBeTruthy();
    await tap('Near me');
    await act(async () => answer({ coords: { latitude: 21.52224, longitude: 70.45788, accuracy: 10 } }));
    expect(last()).toBe('/properties?purpose=SELL&lat=21.522&lng=70.458&km=10&sort=NEAR&limit=20');
    expect(screen.getByText('2.6 km away')).toBeTruthy();
    expect(screen.queryByLabelText('City')).toBeNull();
    items = [];
    await pick('How far', '25');
    expect(last()).toContain('km=25');
    expect(screen.getByText('Nothing near you yet')).toBeTruthy();
    await tap('Search the whole city');
    expect(last()).toBe(`/properties?purpose=SELL&cityId=${CITY}&limit=20`);
    expect(screen.getByRole('link', { name: 'New requirement' }).getAttribute('href')).toBe('/app/requirements/add');
    vi.unstubAllGlobals();
  });

  it('share on WhatsApp: what, price, place and the link, nothing about the owner (Phase 3.10)', async () => {
    await show(<FoundPage id="l1" />);
    const url = new URL(screen.getByRole('link', { name: 'Share' }).getAttribute('href') ?? '');
    expect(url.origin + url.pathname).toBe('https://wa.me/');
    expect(url.searchParams.get('text')).toBe(`See this property on Aangan: 3 BHK Flat, ₹45 lakh, Zanzarda Road, Junagadh\n${window.location.origin}/property/l1`);
  });

  it('Lite mode: the map comes only after a tap (Phase 3.10)', async () => {
    const member: Member = { id: 'lite', fullName: 'Kiran Vyas', email: 'kiran@example.com', role: 'CUSTOMER', status: 'ACTIVE', sessionKind: 'browser', demo: null };
    renderWithPrefs(<MemberProvider value={member}><FoundPage id="l1" /></MemberProvider>, { locale: 'en', lite: true });
    await act(async () => {});
    await tap('Show the map');
    expect(screen.queryByRole('button', { name: 'Show the map' })).toBeNull();
  });
});
