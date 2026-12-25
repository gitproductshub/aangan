import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../../../i18n/en';
import { api } from '../../../lib/api';
import { priceText } from '../../../lib/money';
import { upload } from '../../../lib/upload';
import { renderWithPrefs } from '../../../test-utils';
import { EditProperty } from './EditProperty';
import type { ListingFull } from './property-types';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
vi.mock('../../../lib/upload', () => ({ upload: vi.fn() }));
vi.mock('../../../lib/shrink', () => ({ smallPhoto: async (f: Blob) => f, smallVideo: async () => null, videoSeconds: async (f: File) => (f.name === 'long.mp4' ? 90 : null) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
const mocked = vi.mocked(api);
const sending = vi.mocked(upload);

const [FLAT, CITY, AREA] = ['101', '301', '401'].map((n) => `01992000-0000-7000-8000-000000000${n}`) as [string, string, string];
const EMPTY: ListingFull = {
  id: 'l1', purpose: 'SELL', status: 'DRAFT', step: 'place', typeId: FLAT, type: { en: 'Flat', hi: null, gu: null }, form: 'HOME',
  cityId: null, city: null, areaId: null, areaText: null, area: null, address: null, size: null, unit: 'SQFT', price: null, bhk: null, floor: null, floors: null,
  lift: null, parking: null, maintenance: null, carpet: null, builtUp: null, superBuiltUp: null, facing: null, vastu: null, possession: null, ownership: null, gated: null,
  amenities: [], school: null, hospital: null, description: null, sentAt: null, pin: null, cover: null, files: [], updatedAt: '2026-12-25T00:00:00Z',
  rejectReason: null, liveUntil: null, confirmedAt: null, negotiating: false, soldAt: null, ask: false, hiddenFrom: null, renew: false,
};
let listing: ListingFull;
let sent: { path: string; body: Record<string, unknown> }[];
let works: boolean;
const settle = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const open = async () => {
  renderWithPrefs(<EditProperty id="l1" />, { locale: 'en' });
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
    mocked.mockImplementation(async (path, init) => {
      if (init?.method === 'POST') {
        if (!works) return { ok: false, status: 0, error: { code: 'NETWORK' } };
        sent.push({ path, body: init.body as Record<string, unknown> });
        return { ok: true, data: {} as never };
      }
      const data = path === '/lists/CITY' ? [{ id: CITY, en: 'Junagadh', hi: null, gu: null, form: null }] : path.startsWith('/lists/AREA') ? [{ id: AREA, en: 'Moti Baug', hi: null, gu: null, form: null }] : path === '/lists/PROPERTY' ? [] : listing;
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
    listing = { ...EMPTY, step: 'words', cityId: CITY, areaText: 'Main road', size: 900, price: 2_000_000, bhk: 2 };
    await open();
    const words = screen.getByLabelText('Description (optional)');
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
    listing = { ...EMPTY, step: 'media', cityId: CITY, areaText: 'Main road', size: 900, price: 2_000_000, bhk: 2 };
    let n = 0;
    let answer: (ok: boolean) => void = () => undefined;
    sending.mockImplementation((_path, _file, progress) => {
      progress(0.4);
      return new Promise((resolve) => {
        answer = (ok) => resolve(ok ? { ok: true, data: { id: `f${++n}`, kind: 'PHOTO', url: `/big${n}`, small: `/small${n}`, name: null, bytes: 1, width: 4, height: 3, seconds: null } as never } : { ok: false, status: 503, error: { code: 'FILES_OFF' } });
      });
    });
    await open();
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
    expect(screen.getByText('Longer than 1 minute.')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Leave it out' })[0]!);
    expect(screen.queryByText('Cannot be saved now. Add it later.')).toBeNull();
  });

  it('land asks for no rooms and floors: one step less', async () => {
    listing = { ...EMPTY, form: 'LAND', step: 'price', cityId: CITY, areaText: 'Main road', size: 5, unit: 'VIGHA', price: 9_000_000 };
    await open();
    expect(screen.getByText('Step 3 / 6')).toBeTruthy();
    fireEvent.click(button('Next'));
    await settle();
    expect(screen.getByRole('heading', { name: 'Good to know' })).toBeTruthy();
    expect(screen.queryByText('As per vastu')).toBeNull();
  });
});

describe('prices as people say them', () => {
  it('lakh and crore, never "100 lakh"', () => {
    const said = [85_000, 100_000, 4_567_890, 9_999_999, 12_500_000].map((n) => priceText(n, en.money));
    expect(said).toEqual(['₹85,000', '₹1 lakh', '₹45.68 lakh', '₹1 crore', '₹1.25 crore']);
  });
});
