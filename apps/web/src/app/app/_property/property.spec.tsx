import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../../../i18n/en';
import { api } from '../../../lib/api';
import { priceText } from '../../../lib/money';
import { upload } from '../../../lib/upload';
import { renderWithPrefs } from '../../../test-utils';
import { type Member, MemberProvider } from '../member-context';
import { AddProperty } from './AddProperty';
import { EditProperty } from './EditProperty';
import type { ListingFull } from './property-types';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
vi.mock('../../../lib/upload', () => ({ upload: vi.fn() }));
vi.mock('../../../lib/shrink', () => ({ smallPhoto: async (f: Blob) => f, smallVideo: async () => null, videoSeconds: async (f: File) => (f.name === 'long.mp4' ? 260 : null) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
const mocked = vi.mocked(api);
const sending = vi.mocked(upload);

const [FLAT, CITY, AREA] = ['101', '301', '401'].map((n) => `01992000-0000-7000-8000-000000000${n}`) as [string, string, string];
const EMPTY: ListingFull = {
  helping: null, byBroker: false, whose: null, ownerName: null, ownerPhone: null, pincode: null,
  id: 'l1', purpose: 'SELL', status: 'DRAFT', step: 'place', complete: false, again: false, typeId: FLAT, type: { en: 'Flat', hi: null, gu: null }, form: 'FLAT',
  cityId: null, city: null, areaId: null, areaText: null, area: null, address: null, size: null, unit: 'SQFT', price: null, bhk: null, floor: null, floors: null,
  lift: null, parking: null, maintenance: null, carpet: null, builtUp: null, superBuiltUp: null, facing: null, vastu: null, possession: null, ownership: null, gated: null,
  amenities: [], school: null, hospital: null, description: null, sentAt: null, pin: null, cover: null, files: [], updatedAt: '2026-12-25T00:00:00Z',
  rejectReason: null, heldReason: null, byAangan: false, correctedAt: null, liveUntil: null, confirmedAt: null, negotiating: false, soldAt: null, ask: false, hiddenFrom: null, renew: false,
  deposit: null, tenants: [], furnishing: null, survey: null, water: [], road: null, truck: null, power: null, zone: null,
};
let listing: ListingFull;
let sent: { path: string; body: Record<string, unknown> }[];
let works: boolean;
let kinds: string[] = [];
let used = 0;
const READY = { cityId: CITY, areaText: 'Main road', size: 900, price: 2_000_000, bhk: 2, floor: 1, floors: 4, possession: 'READY' } as const;
const TYPES = (['FLAT', 'LAND', 'FARM', 'FACTORY'] as const).map((form, i) => ({ id: `01992000-0000-7000-8000-00000000090${i}`, en: ['Flat', 'Plot', 'Farm', 'Godown'][i], hi: null, gu: null, form }));
const settle = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const open = async () => {
  renderWithPrefs(<MemberProvider value={{ role: 'CUSTOMER' } as Member}><EditProperty id="l1" /></MemberProvider>, { locale: 'en' });
  await settle();
  // The areas of the only city come after it is chosen.
  await settle();
};
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
/** Everything that reached the server, put together. */
const kept = () => Object.assign({}, ...sent.map((s) => s.body)) as Record<string, unknown>;

describe('Add property, step by step', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.scrollTo = vi.fn();
    listing = { ...EMPTY };
    sent = [];
    works = true;
    used = 0;
    mocked.mockImplementation(async (path, init) => {
      if (init?.method === 'POST') {
        if (!works) return { ok: false, status: 0, error: { code: 'NETWORK' } };
        sent.push({ path, body: init.body as Record<string, unknown> });
        return { ok: true, data: {} as never };
      }
      const data = path === '/lists/CITY' ? [{ id: CITY, en: 'Junagadh', hi: null, gu: null, form: null }] : path.startsWith('/lists/AREA') ? [{ id: AREA, en: 'Moti Baug', hi: null, gu: null, form: null }] : path === '/lists/PROPERTY' ? TYPES : path === '/customer/start' ? { kinds } : path === '/my-listings/summary' ? { counts: {}, used, most: 3, ask: [], renew: [], drafts: [], videoMinutes: 4 } : listing;
      return { ok: true, data: data as never };
    });
  });
  afterEach(async () => {
    cleanup();
    await vi.runAllTimersAsync();
    vi.useRealTimers();
  });

  it('place: the only city is chosen by itself, an area of the list is recognised, every answer is saved by itself', async () => {
    await open();
    expect(button('Junagadh').getAttribute('aria-pressed')).toBe('true');
    expect(button('Next').disabled).toBe(true);
    expect(screen.getByText('Missing: Area')).toBeTruthy();
    type('Area or road', 'moti baug');
    expect(button('Moti Baug').getAttribute('aria-pressed')).toBe('true');
    expect(button('Next').disabled).toBe(false);
    await settle(1000);
    expect(kept()).toEqual({ cityId: CITY, areaId: AREA, areaText: null });
    fireEvent.click(button('Next'));
    await settle();
    expect(screen.getByRole('heading', { name: 'Size and price' })).toBeTruthy();
    expect(kept().step).toBe('price');
  });

  it('price: only digits, the price in words, nothing wrong is sent', async () => {
    listing = { ...EMPTY, step: 'price', cityId: CITY, areaText: 'Main road' };
    await open();
    type('Size', '12a50.255');
    expect(screen.getByLabelText<HTMLInputElement>('Size').value).toBe('1250.25');
    type('Your price', '0');
    fireEvent.blur(screen.getByLabelText('Your price'));
    expect(screen.getByText('Enter the price.')).toBeTruthy();
    expect(button('Next').disabled).toBe(true);
    await settle(1000);
    expect(kept()).toEqual({ size: 1250.25 });
    type('Your price', '4500000');
    expect(screen.getAllByText(/₹45 lakh/).length).toBeGreaterThan(0);
    expect(button('Next').disabled).toBe(false);
  });

  it('last step: a phone number stops the sending and is never saved; no network says so and is tried again', async () => {
    listing = { ...EMPTY, ...READY, step: 'words' };
    await open();
    const words = screen.getByRole('textbox', { name: 'Description' });
    fireEvent.change(words, { target: { value: 'Call 98250-12345' } });
    expect(screen.getByText('Remove the phone number, email or link.')).toBeTruthy();
    expect(button('Send to Aangan').disabled).toBe(true);
    await settle(1000);
    expect(sent).toEqual([]);
    works = false;
    fireEvent.change(words, { target: { value: 'Morning sun' } });
    await settle(1000);
    expect(screen.getByText('Not saved')).toBeTruthy();
    works = true;
    await settle(5000);
    expect(screen.getByText('Saved')).toBeTruthy();
    expect(kept()).toEqual({ description: 'Morning sun' });
    fireEvent.click(button('Send to Aangan'));
    await settle();
    expect(sent.at(-1)?.path).toBe('/my-listings/l1/send');
  });

  it('photos: one after the other, a failed one can be tried again or left out; too many and too long is said; Send waits', async () => {
    URL.createObjectURL = () => 'blob:x';
    URL.revokeObjectURL = () => undefined;
    listing = { ...EMPTY, ...READY, step: 'media' };
    let n = 0;
    let answer: (ok: boolean) => void = () => undefined;
    sending.mockImplementation((_path, _file, progress) => {
      progress(0.4);
      return new Promise((resolve) => {
        answer = (ok) => resolve(ok ? { ok: true, data: { id: `f${++n}`, kind: 'PHOTO', url: `/big${n}`, small: `/small${n}`, name: null, bytes: 1, width: 4, height: 3, seconds: null } as never } : { ok: false, status: 503, error: { code: 'FILES_OFF' } });
      });
    });
    await open();
    expect(screen.getByText('Up to 15 photos, each up to 20 MB.')).toBeTruthy();
    expect(screen.getByText(/^Up to 4 minutes and 50 MB\./)).toBeTruthy();
    expect(screen.getByText(/title deed, Index-2 or tax bill/)).toBeTruthy();
    const box = (kind: string) => document.querySelector<HTMLInputElement>(`input[accept^="${kind}"]:not([capture])`)!;
    const files = (count: number, name = 'a.jpg') => Array.from({ length: count }, () => new File(['x'], name));
    fireEvent.change(box('image'), { target: { files: files(17) } });
    expect(screen.getByText('At most 15. The others were left out.')).toBeTruthy();
    await settle();
    expect(sending).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('progressbar', { name: 'Sending 40%' })).toBeTruthy();
    answer(true);
    await settle();
    expect(screen.getByRole('button', { name: 'Photo 1' }).textContent).toBe('Cover');
    answer(false);
    await settle();
    expect(screen.getByText('Cannot be saved now. Add it later.')).toBeTruthy();
    fireEvent.change(box('video'), { target: { files: files(1, 'long.mp4') } });
    fireEvent.click(button('Next'));
    await settle();
    expect(button('Send to Aangan').disabled).toBe(true);
    expect(screen.getByText('Files are still being sent.')).toBeTruthy();
    for (let i = 0; i < 13; i++) {
      answer(true);
      await settle();
    }
    expect(button('Send to Aangan').disabled).toBe(false);
    expect(screen.getByText('Photos: 14')).toBeTruthy();
    fireEvent.click(button('Back'));
    await settle();
    expect(screen.getByText('Longer than 4 minutes.')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Leave it out' })[0]!);
    expect(screen.queryByText('Cannot be saved now. Add it later.')).toBeNull();
  });

  it('land asks for no rooms and floors: one step less; what may be left out is open, without a star', async () => {
    listing = { ...EMPTY, form: 'LAND', step: 'price', cityId: CITY, areaText: 'Main road', size: 5, unit: 'VIGHA', price: 9_000_000 };
    await open();
    expect(screen.getByText('Step 3 / 5')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Facing' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /information/ })).toBeNull();
    expect(button('Next').disabled).toBe(false);
    expect(screen.queryByText('Bedrooms')).toBeNull();
    fireEvent.click(button('Next'));
    await settle();
    expect(screen.getByText('Step 4 / 5')).toBeTruthy();
  });

  it('on rent: rent, deposit and to whom; nothing about owning it', async () => {
    listing = { ...EMPTY, purpose: 'RENT', step: 'price', cityId: CITY, areaText: 'Main road', size: 900 };
    await open();
    expect(screen.getByRole('heading', { name: 'Size, rent and deposit' })).toBeTruthy();
    type('Rent a month', '12000');
    expect(screen.getAllByText('₹12,000 a month').length).toBeGreaterThan(0);
    expect(button('Next').disabled).toBe(true);
    type('Deposit', '0');
    expect(button('Next').disabled).toBe(false);
    fireEvent.click(button('Next'));
    await settle();
    const floors = () => within(screen.getByRole('group', { name: 'How many floors has the building?' }));
    fireEvent.click(within(screen.getByRole('group', { name: 'How many bedrooms?' })).getByRole('button', { name: '3' }));
    // Never "0 = ground floor"; a building is not lower than the floor of the flat.
    fireEvent.click(floors().getByRole('button', { name: '2' }));
    fireEvent.click(within(screen.getByRole('group', { name: 'On which floor is the flat?' })).getByRole('button', { name: '4' }));
    expect(floors().queryByRole('button', { name: '3' })).toBeNull();
    expect(floors().queryByRole('button', { pressed: true })).toBeNull();
    fireEvent.click(floors().getByRole('button', { name: 'Higher' }));
    fireEvent.change(floors().getByLabelText('Number of floors'), { target: { value: '22' } });
    expect(button('Next').disabled).toBe(true);
    expect(screen.getByText('Missing: For whom, 1 more')).toBeTruthy();
    fireEvent.click(button('Company'));
    fireEvent.click(button('Family'));
    fireEvent.click(button('Some furniture'));
    expect(button('Next').disabled).toBe(false);
    fireEvent.click(button('Next'));
    await settle();
    expect(kept()).toMatchObject({ price: 12_000, deposit: 0, tenants: ['FAMILY', 'COMPANY'], furnishing: 'SEMI', bhk: 3, floor: 4, floors: 22 });
    expect(screen.queryByText('Ownership')).toBeNull();
  });

  it('farm land: the fewest questions, vigha, water and road, the survey number is private', async () => {
    listing = { ...EMPTY, form: 'FARM', type: { en: 'Farm', hi: null, gu: null }, step: 'price', cityId: CITY, areaText: 'Main road', size: 5, unit: 'VIGHA', price: 9_000_000 };
    await open();
    expect(screen.getByText('Step 3 / 6')).toBeTruthy();
    expect(within(screen.getByLabelText('Measured in')).queryByRole('option', { name: 'sq ft' })).toBeNull();
    fireEvent.click(button('Next'));
    await settle();
    expect(screen.getByRole('heading', { name: 'Water and road' })).toBeTruthy();
    fireEvent.click(button('Canal'));
    fireEvent.click(button('Yes'));
    fireEvent.change(screen.getByRole('textbox', { name: 'Survey number' }), { target: { value: '142/2' } });
    fireEvent.click(button('Next'));
    await settle();
    expect(screen.getByRole('heading', { name: 'Photos and 7/12' })).toBeTruthy();
    expect(kept()).toEqual({ step: 'media', water: ['CANAL'], road: true, survey: '142/2' });
    // The picture of what others will see does not show it.
    expect(document.body.textContent).not.toContain('142/2');
  });

  it('sell turned to rent: the price is asked again; a plot is not on rent, so another kind has to be tapped', async () => {
    listing = { ...EMPTY, ...READY, step: 'type' };
    await open();
    expect(button('Farm')).toBeTruthy();
    fireEvent.click(button('Give on rent'));
    await settle();
    expect(kept()).toEqual({ purpose: 'RENT', price: null, deposit: null });
    expect(screen.queryByRole('button', { name: 'Farm' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Plot' })).toBeNull();
    cleanup();
    sent = [];
    listing = { ...EMPTY, step: 'type', form: 'LAND', typeId: TYPES[1]!.id, unit: 'VIGHA', price: 2_000_000 };
    await open();
    fireEvent.click(button('Give on rent'));
    await settle();
    expect(sent).toEqual([]);
    expect(button('Next').disabled).toBe(true);
    fireEvent.click(button('Flat'));
    await settle();
    expect(kept()).toEqual({ typeId: TYPES[0]!.id, step: 'place', unit: 'SQFT', size: null, purpose: 'RENT', price: null, deposit: null });
  });

  it('broker: whose property it is comes second; name and number only for an owner; the pincode out of the address (Phase 5.2)', async () => {
    listing = { ...EMPTY, byBroker: true, step: 'owner' };
    await open();
    expect(screen.getByText('Step 2 / 7')).toBeTruthy();
    expect(button('Next').disabled).toBe(true);
    expect(screen.queryByLabelText('Name of the owner')).toBeNull();
    fireEvent.click(button(/^An owner's/));
    expect(button('Next').disabled).toBe(true);
    type('Name of the owner', 'Zaver Malik');
    type('Number of the owner', '98765012349');
    fireEvent.click(button('Next'));
    await settle();
    expect(kept()).toEqual({ step: 'place', whose: 'OWNER', ownerName: 'Zaver Malik', ownerPhone: '9876501234' });
    type('Full address', 'B-402, Shanti Flats, 362 001');
    expect(screen.getByLabelText<HTMLInputElement>('Pincode').value).toBe('362001');
    type('Pincode', '36२0a');
    fireEvent.blur(screen.getByLabelText('Pincode'));
    expect(screen.getByText('Six digits, for example 362001.')).toBeTruthy();
    cleanup();
    await settle();
    sent = [];
    listing = { ...EMPTY, byBroker: true, step: 'owner', whose: 'OWNER', ownerName: 'Zaver Malik', ownerPhone: '9876501234' };
    await open();
    // The preview is what others see: nothing of the owner.
    expect(document.body.textContent).not.toMatch(/Zaver|98765/);
    fireEvent.click(button(/^My own/));
    fireEvent.click(button('Next'));
    await settle();
    expect(kept()).toEqual({ step: 'place', whose: 'MINE', ownerName: null, ownerPhone: null });
  });

  it('"?" explains only this step, in the language of the app; another one can be tapped', async () => {
    vi.useRealTimers();
    await act(async () => void renderWithPrefs(<MemberProvider value={{ role: 'CUSTOMER' } as Member}><EditProperty id="l1" /></MemberProvider>, { locale: 'en' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Help for this step' }));
    const card = within(screen.getByRole('dialog'));
    expect(await card.findByText('Area or road')).toBeTruthy();
    expect(card.queryByText('Bedrooms')).toBeNull();
    fireEvent.click(card.getByRole('button', { name: 'ગુજરાતી' }));
    expect(await card.findByText('વિસ્તાર કે રોડ')).toBeTruthy();
    fireEvent.click(card.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    vi.useFakeTimers();
  });

  it('no free place left: said at the start and before sending', async () => {
    used = 3;
    listing = { ...EMPTY, ...READY, step: 'words' };
    await open();
    expect(screen.getByRole('note').textContent).toBe('All 3 places of your plan are full. You can fill it in, it stays as a draft.');
  });

  it('first tap: sold or on rent; a farmer sees farm land first, somebody with a factory the godown', async () => {
    const show = async (rent = false) => {
      renderWithPrefs(<MemberProvider value={{ role: 'CUSTOMER' } as Member}><AddProperty rent={rent} /></MemberProvider>, { locale: 'en' });
      await settle();
      return screen.getAllByRole('button').map((b) => b.textContent).filter((x) => TYPES.some((k) => k.en === x));
    };
    kinds = ['BUYER'];
    expect(await show()).toEqual(['Flat', 'Plot', 'Farm', 'Godown']);
    cleanup();
    kinds = ['INDUSTRY', 'FARMER'];
    expect(await show()).toEqual(['Godown', 'Farm', 'Plot', 'Flat']);
    cleanup();
    expect(await show(true)).toEqual(['Godown', 'Flat']);
    fireEvent.click(button('Godown'));
    await settle();
    expect(sent.at(-1)).toEqual({ path: '/my-listings', body: { purpose: 'RENT', typeId: TYPES[3]!.id } });
  });
});

describe('prices as people say them', () => {
  it('lakh and crore, never "100 lakh"', () => {
    const said = [85_000, 100_000, 4_567_890, 9_999_999, 12_500_000].map((n) => priceText(n, en.money));
    expect(said).toEqual(['₹85,000', '₹1 lakh', '₹45.68 lakh', '₹1 crore', '₹1.25 crore']);
  });
});
