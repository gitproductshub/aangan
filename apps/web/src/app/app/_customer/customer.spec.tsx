import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../../lib/api';
import { renderWithPrefs } from '../../../test-utils';
import { type Member, MemberProvider } from '../member-context';
import { CustomerHome } from './CustomerHome';
import type { CustomerStart } from './customer-types';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
const mocked = vi.mocked(api);

const FRESH: CustomerStart = { guide: true, kinds: [], mode: 'BUY', city: 'Junagadh', phoneMasked: '+91 98••••3210' };
let start: CustomerStart;
let saved: { path: string; body: unknown }[];
/** Every test has its own member, so nothing kept by one shows in the next. */
let n = 0;
async function open(): Promise<void> {
  const member: Member = { id: `customer-${++n}`, fullName: 'Kiran Vyas', email: 'kiran@example.com', role: 'CUSTOMER', status: 'ACTIVE', sessionKind: 'remembered', demo: null };
  renderWithPrefs(<MemberProvider value={member}><CustomerHome /></MemberProvider>, { locale: 'en' });
  await act(async () => {});
}
const tap = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
  await act(async () => {});
};

describe('Customer Home', () => {
  beforeEach(() => {
    window.scrollTo = vi.fn();
    start = { ...FRESH };
    saved = [];
    mocked.mockImplementation(async (path, init) => {
      if (init?.method === 'POST') {
        saved.push({ path, body: init.body });
        return { ok: true, data: {} as never };
      }
      return { ok: true, data: (path === '/lists/CITY' ? [{ id: '1', en: 'Junagadh', hi: null, gu: null }] : path === '/my-listings/summary' ? { counts: {}, used: 0, most: 3, ask: [], renew: [], drafts: [], videoMinutes: 4 } : start) as never };
    });
  });
  afterEach(cleanup);

  it('first time: four questions, one on a screen; the answers are saved and Home opens in the chosen mode', async () => {
    await open();
    expect(screen.getByText('Step 1 / 4')).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Next' }).disabled).toBe(true);
    await tap(/^Farming/);
    await tap(/^Sell/);
    await tap('Next');
    // The city of the registration stands there; a wrong one cannot go on.
    const city = screen.getByLabelText<HTMLInputElement>('City, town or village');
    expect(city.value).toBe('Junagadh');
    fireEvent.change(city, { target: { value: '1' } });
    fireEvent.blur(city);
    expect(screen.getByText('Enter your city.')).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Next' }).disabled).toBe(true);
    // Aangan is not in every city yet; the city may be typed all the same.
    fireEvent.change(city, { target: { value: 'Keshod' } });
    expect(screen.getByText('Aangan is coming to your city soon.')).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Next' }).disabled).toBe(false);
    await tap('Junagadh');
    expect(screen.queryByText('Aangan is coming to your city soon.')).toBeNull();
    await tap('Next');
    expect(screen.getByText('+91 98••••3210')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Change number' }).getAttribute('href')).toBe('/app/account');
    await tap('Yes, this is right');
    await tap(/^Sell/);
    expect(saved).toEqual([{ path: '/customer/answers', body: { kinds: ['SELLER', 'FARMER'], city: 'Junagadh', mode: 'SELL' } }]);
    expect(screen.getByRole('button', { name: 'Sell' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('heading', { name: 'Sell your property' })).toBeTruthy();
    expect(screen.getByText('Sell, Farming')).toBeTruthy();
  });

  it('Back keeps the answers; there is no Skip; not saved = a clear line and nothing lost', async () => {
    await open();
    await tap(/^Buy/);
    await tap('Next');
    await tap('Back');
    expect(screen.getByRole('button', { name: /^Buy/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull();
    await tap('Next');
    await tap('Next');
    await tap('Yes, this is right');
    mocked.mockResolvedValueOnce({ ok: false, status: 0, error: {} });
    await tap(/^Buy/);
    expect(screen.getByRole('alert').textContent).toBe('Not saved. Please try again.');
    await tap(/^Buy/);
    expect(saved).toHaveLength(1);
    expect(screen.getByRole('heading', { name: 'Find your property' })).toBeTruthy();
  });

  it('the switch changes the page at once and is remembered; what is not built yet is no link', async () => {
    start = { ...FRESH, guide: false, kinds: ['BUYER'] };
    await open();
    await tap('Rent');
    expect(saved).toEqual([{ path: '/customer/mode', body: { mode: 'RENT' } }]);
    expect(screen.getByRole('heading', { name: 'Rent made simple' })).toBeTruthy();
    for (const line of screen.getAllByText('Coming soon')) expect(line.closest('a')).toBeNull();
    // "Change" opens the same questions; Cancel changes nothing.
    await tap('Change');
    expect(screen.getByRole('button', { name: /^Buy/ }).getAttribute('aria-pressed')).toBe('true');
    await tap('Cancel');
    expect(saved).toHaveLength(1);
    expect(screen.getByRole('heading', { name: 'Rent made simple' })).toBeTruthy();
  });

  it('"Change number" and then Back: the same question again, with the answers, first time and with "Change"', async () => {
    for (const guide of [true, false]) {
      start = { ...FRESH, guide, kinds: guide ? [] : ['BUYER'] };
      await open();
      if (!guide) await tap('Change');
      await tap(/^Farming/);
      await tap('Next');
      await tap('Next');
      const link = screen.getByRole('link', { name: 'Change number' });
      link.addEventListener('click', (e) => e.preventDefault());
      fireEvent.click(link);
      cleanup();
      n--;
      await open();
      expect(screen.getByText('Step 3 / 4')).toBeTruthy();
      await tap('Back');
      await tap('Back');
      expect(screen.getByRole('button', { name: /^Farming/ }).getAttribute('aria-pressed')).toBe('true');
      cleanup();
    }
  });
});
