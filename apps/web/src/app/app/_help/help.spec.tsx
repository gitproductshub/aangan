import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../../lib/api';
import { renderWithPrefs } from '../../../test-utils';
import { keptFind } from '../_find/kept';
import { type Member, MemberProvider } from '../member-context';
import type { Need } from './help-types';
import { FriendsScreen } from './FriendsScreen';
import { MyPlan } from './MyPlan';
import { NeedForm } from './NeedForm';
import { NeedsScreen } from './NeedsScreen';
import { writeDate } from './papers';
import { PapersScreen } from './PapersScreen';
import { RateCard } from './RateCard';
import { ReportPart } from './ReportPart';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace }) }));
const mocked = vi.mocked(api);
const name = (en: string) => ({ en, hi: null, gu: null });
const flat: Need = { id: 'n1', purpose: 'SELL', typeId: 't1', cityId: 'c1', areaId: 'a1', min: null, max: 4_500_000, bhk: 2, furnishing: 'FURNISHED', tenant: null, possession: null, zone: null, road: false, note: 'Near a school', type: name('Flat'), form: 'FLAT', city: name('Junagadh'), area: name('Zanzarda Road'), open: true, at: '2026-12-25T06:00:00.000Z', found: 3 };
let needs: Need[];
let refuse: string | null;
let sent: { path: string; body: unknown }[];
let n = 0;
let id: string;
const show = async (ui: React.ReactElement) => {
  id = `h${++n}`;
  const member: Member = { id, fullName: 'Kiran Vyas', email: 'kiran@example.com', role: 'CUSTOMER', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 };
  renderWithPrefs(<MemberProvider value={member}>{ui}</MemberProvider>, { locale: 'en' });
  await act(async () => {});
};
const tap = async (label: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name: label }));
  await act(async () => {});
};
const button = (label: string) => screen.getByRole<HTMLButtonElement>('button', { name: label });

beforeEach(() => {
  needs = [flat];
  refuse = null;
  sent = [];
  replace.mockClear();
  mocked.mockImplementation(async (path, init) => {
    if (init?.method === 'POST') {
      sent.push({ path, body: init.body });
      return (refuse ? { ok: false, status: 409, error: { code: refuse } } : { ok: true, data: { id: 'n2' } }) as never;
    }
    const lists: Record<string, unknown> = {
      '/lists/PROPERTY': [{ id: 't1', ...name('Flat'), form: 'FLAT' }, { id: 't2', ...name('Farm land'), form: 'FARM' }],
      '/lists/CITY': [{ id: 'c1', ...name('Junagadh') }],
      '/lists/AREA?of=c1': [{ id: 'a1', ...name('Zanzarda Road') }],
      '/customer/start': { city: 'junagadh' },
      '/referral': { code: 'ABCDEFGHJK', each: 100, joined: 2, waiting: 100, points: 300 },
      '/my-plan/choices': [],
      '/my-bills?limit=20': { items: [], total: 0, nextCursor: null },
      '/my-plan': { plan: null, free: { en: 'Free', hi: 'Free', gu: 'Free' }, numbers: [{ what: 'properties', most: 3, used: 2 }, { what: 'photos', most: 15, used: null }], waiting: 0 },
    };
    return { ok: true, data: (lists[path] ?? { items: path.includes('closed') ? [] : needs, total: needs.length }) as never };
  });
});
afterEach(cleanup);

describe('requirements (P5, Phase 3.8)', () => {
  it('says what is looked for and how many fit; "See them" opens the search with the same wish', async () => {
    await show(<NeedsScreen />);
    expect(screen.getByText('2 BHK Flat to buy')).toBeTruthy();
    expect(screen.getByText('Up to ₹45 lakh')).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: /Fits now: 3/ }));
    expect(keptFind(id, 'SELL').wish).toMatchObject({ typeId: 't1', cityId: 'c1', areaId: 'a1', max: 4_500_000, more: { bhk: 2, furnishing: 'FURNISHED' } });
    await tap('Close');
    // The X says "Close" too: the last one is the answer.
    fireEvent.click(within(screen.getByRole('dialog')).getAllByRole('button', { name: 'Close' }).at(-1)!);
    await act(async () => {});
    expect(sent).toEqual([{ path: '/requirements/n1/open', body: { open: false } }]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('nothing fits: the search opens with fewer wishes', async () => {
    needs = [{ ...flat, found: 0 }];
    await show(<NeedsScreen />);
    fireEvent.click(screen.getByRole('link', { name: /Nothing fits yet/ }));
    expect(keptFind(id, 'SELL').wish).toMatchObject({ typeId: 't1', cityId: 'c1', areaId: null, max: null, more: {} });
  });

  it('new one: the line says what is missing, the own city is there, the questions follow the kind', async () => {
    await show(<NeedForm />);
    expect(screen.getByText('Choose the kind')).toBeTruthy();
    expect(screen.getByLabelText<HTMLSelectElement>('City').value).toBe('c1');
    await tap('Farm land');
    expect(screen.queryByText('2 BHK')).toBeNull();
    await tap('Flat');
    await tap('2 BHK');
    expect(screen.getByText('Up to how much?')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Up to'), { target: { value: '3000000' } });
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '4000000' } });
    expect(button('Save requirement').disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('In your own words'), { target: { value: 'Call 9825012345' } });
    expect(button('Save requirement').disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('In your own words'), { target: { value: 'Ground floor' } });
    refuse = 'NEEDS_FULL';
    await tap('Save requirement');
    expect(screen.getByText('Already 5 open. Close one first.')).toBeTruthy();
    refuse = null;
    await tap('Save requirement');
    expect(sent.at(-1)).toEqual({ path: '/requirements', body: { purpose: 'SELL', typeId: 't1', cityId: 'c1', areaId: null, min: null, max: 3_000_000, bhk: 2, furnishing: null, tenant: null, possession: null, zone: null, road: false, note: 'Ground floor' } });
  });
});

describe('report, stars, friends, plan, papers (Phase 3.8)', () => {
  it('a report: "Something else" needs words', async () => {
    const done = vi.fn();
    await show(<ReportPart listingId="l1" reported={false} onDone={done} />);
    await tap('Report this listing');
    expect(button('Send to Aangan').disabled).toBe(true);
    await tap('Something else');
    expect(button('Send to Aangan').disabled).toBe(true);
    await tap('It is already sold or rented');
    await tap('Send to Aangan');
    expect(sent).toEqual([{ path: '/reports', body: { listingId: 'l1', reason: 'SOLD' } }]);
    expect(done).toHaveBeenCalled();
  });

  it('stars: other ready words for good and bad ones', async () => {
    await show(<RateCard enquiryId="e1" rating={null} onChanged={async () => {}} />);
    expect(screen.queryByRole('button', { name: 'Save stars' })).toBeNull();
    await tap('5 of 5 stars');
    await tap('Polite');
    await tap('2 of 5 stars');
    expect(screen.queryByRole('button', { name: 'Polite' })).toBeNull();
    await tap('No answer');
    await tap('Save stars');
    expect(sent).toEqual([{ path: '/enquiries/e1/rating', body: { stars: 2, points: ['SLOW'] } }]);
  });

  it('stars for the shop of a vendor have their own words (P6; Phase 8.4)', async () => {
    await show(<RateCard enquiryId="e1" shop rating={{ stars: 5, points: ['GOOD_WORK'] }} onChanged={async () => {}} />);
    expect(screen.getByText('How was the shop?')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'All was as described' })).toBeNull();
    await tap('On time');
    await tap('Save stars');
    expect(sent).toEqual([{ path: '/enquiries/e1/rating', body: { stars: 5, points: ['GOOD_WORK', 'ON_TIME'] } }]);
  });

  it('friends: the own link and the points; the plan says what is used', async () => {
    await show(<FriendsScreen />);
    expect(screen.getByText(`${window.location.origin}/register?ref=ABCDEFGHJK`)).toBeTruthy();
    expect(screen.getByText('300')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Send on WhatsApp' }).getAttribute('href')).toContain('ref%3DABCDEFGHJK');
    cleanup();
    await show(<MyPlan />);
    expect(screen.getByText('2 of 3')).toBeTruthy();
    expect(screen.getByText('up to 15')).toBeTruthy();
  });

  it('rent papers: what is typed stands on the paper, nothing is sent', async () => {
    await show(<PapersScreen />);
    const asked = mocked.mock.calls.length;
    fireEvent.change(screen.getAllByLabelText('Full name')[0]!, { target: { value: 'Ramesh Patel' } });
    const day = screen.getByLabelText<HTMLInputElement>('From which day');
    for (const value of ['0', '01', '01/0', '01/01', '01/01/2027']) fireEvent.change(day, { target: { value } });
    expect(day.value).toBe('01/01/2027');
    fireEvent.change(screen.getByLabelText('Rent a month'), { target: { value: '12000' } });
    const [paper] = screen.getAllByRole('article');
    expect(paper!.textContent).toContain('Owner: Ramesh Patel');
    expect(paper!.textContent).toContain('from 01/01/2027 for 11 months, until 30/11/2027');
    expect(paper!.textContent).toContain('₹12,000');
    await tap('Police form for the tenant');
    expect(screen.getAllByRole('article')[0]!.textContent).toContain('Ramesh Patel');
    expect(mocked.mock.calls.length).toBe(asked);
  });

  it('dates: "/" by itself, no day that does not exist, the end of the time', () => {
    expect(writeDate.type('17', '1')).toBe('17/');
    expect(writeDate.type('17', '17/')).toBe('17');
    expect(writeDate.type('17122026', '')).toBe('17/12/2026');
    expect(writeDate.isDay('31/02/2027')).toBe(false);
    expect(writeDate.until('15/03/2027', 12)).toBe('14/03/2028');
    expect(writeDate.until('31/10/2026', 4)).toBe('28/02/2027');
    expect(writeDate.until('01/02/2027', 1)).toBe('28/02/2027');
  });
});
