import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../../lib/api';
import { renderWithPrefs } from '../../../test-utils';
import { MyPlan } from '../_help/MyPlan';
import { MemberProvider } from '../member-context';
import { MyShop } from './MyShop';
import { Ratings } from './Ratings';
import { VendorHome } from './VendorHome';
import type { OwnShop } from './vendor-types';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
const mocked = vi.mocked(api);
const many = (what: string, n: number) => Array.from({ length: n }, (_, i) => ({ id: `${what}${i}`, en: `${what} ${i}`, hi: null, gu: null }));
const empty: OwnShop = { publicId: null, name: null, city: 'Junagadh', address: null, opensAt: null, closesAt: null, closedDays: [], pin: null, photo: null, picture: null, categoryIds: [], areaIds: [], categories: many('Work', 13), areas: many('Area', 3), badge: { verified: null, waiting: null, refused: null } };
let answer: OwnShop;
let sent: unknown[];
const show = async (ui = <MyShop />) => {
  renderWithPrefs(ui, { locale: 'en' });
  await act(async () => {});
};
const set = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const tap = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const save = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Save shop' });

beforeEach(() => {
  answer = empty;
  sent = [];
  mocked.mockImplementation(async (path, init) => {
    if (init?.method === 'POST') sent.push(init.body);
    return { ok: true, data: init?.method === 'POST' ? undefined : path === '/agreements/numbers' ? { waiting: 2 } : path === '/enquiries/numbers' ? { in: 3, out: 0 } : answer } as never;
  });
});
afterEach(cleanup);

describe('My shop of a vendor (P6; Phase 8.1)', () => {
  it('only the name and the work are needed; hours need both times', async () => {
    await show();
    expect(screen.getByText('Not on the website yet. Fill in the name and what you do.')).toBeTruthy();
    expect(screen.getByText('Missing: Name of your shop, What you do')).toBeTruthy();
    set('Name of your shop', 'Kala Interiors');
    for (let i = 0; i < 5; i++) tap(`Work ${i}`);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Work 5' }).disabled).toBe(true);
    expect(save().disabled).toBe(false);
    set('Opens at', '570');
    expect(save().disabled).toBe(true);
    expect(screen.getByText('Missing: When are you open?')).toBeTruthy();
    // Never closing before opening.
    expect(Array.from(screen.getByLabelText<HTMLSelectElement>('Closes at').options)[1]?.textContent).toBe('10:00\u00a0AM');
    set('Closes at', '1200');
    tap('Sunday');
    tap('Area 1');
    answer = { ...empty, publicId: 's1', name: 'Kala Interiors', categoryIds: ['Work0', 'Work1', 'Work2', 'Work3', 'Work4'], opensAt: 570, closesAt: 1200, closedDays: [0], areaIds: ['Area1'] };
    fireEvent.click(save());
    await act(async () => {});
    expect(sent).toEqual([{ name: 'Kala Interiors', address: null, opensAt: 570, closesAt: 1200, closedDays: [0], pin: null, categoryIds: answer.categoryIds, areaIds: ['Area1'] }]);
    expect(screen.getByRole('link', { name: 'See my shop' }).getAttribute('href')).toBe('/vendors/s1');
    expect(screen.getByText('Junagadh', { exact: false, selector: 'p' }).textContent).toContain('9:30\u00a0AM to 8:00\u00a0PM');
    expect(save().disabled).toBe(true);
  });

  it('Verified (P6; Phase 8.4): asked only for what is saved; another address takes it away', async () => {
    const is = `Kala Interiors, 12, Station Road`;
    await show();
    expect(screen.getByText('First write the name and address and save the shop.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ask for the badge' })).toBeNull();
    cleanup();
    answer = { ...empty, publicId: 's1', name: 'Kala Interiors', address: '12, Station Road', categoryIds: ['Work0'] };
    await show();
    set('Address of the shop', '14, Station Road');
    expect(screen.queryByRole('button', { name: 'Ask for the badge' })).toBeNull();
    set('Address of the shop', '12, Station Road');
    answer = { ...answer, badge: { verified: null, waiting: is, refused: null } };
    tap('Ask for the badge');
    await act(async () => {});
    expect(mocked.mock.calls.some(([path]) => path === '/vendor/shop/badge')).toBe(true);
    expect(screen.getByText('Being checked')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Take back' })).toBeTruthy();
    cleanup();
    answer = { ...answer, badge: { verified: is, waiting: null, refused: null } };
    await show();
    expect(screen.getByText('Verified')).toBeTruthy();
    expect(screen.queryByText(/the badge goes/)).toBeNull();
    set('Name of your shop', 'Kala Kitchens');
    expect(screen.getByText('With another name or address the badge goes. Then ask for it again.')).toBeTruthy();
    cleanup();
    answer = { ...answer, badge: { verified: null, waiting: null, refused: { number: is, reason: 'Nobody there' } } };
    await show();
    expect(screen.getByText('Not given: Nobody there')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ask for the badge' })).toBeTruthy();
  });

  it('Ratings (P6; Phase 8.4): none, too few to show, and the stars with their words', async () => {
    const stars = async (reviews: object) => {
      cleanup();
      mocked.mockImplementation(async (path) => ({ ok: true, data: path === '/vendor/shop/stars' ? reviews : answer }) as never);
      await show(<Ratings />);
    };
    await stars({ n: 0, stars: null, spread: [], points: [] });
    expect(screen.getByRole('link', { name: 'See enquiries' }).getAttribute('href')).toBe('/app/enquiries');
    await stars({ n: 2, stars: null, spread: [], points: [] });
    expect(screen.getByText('2 of 3 customers')).toBeTruthy();
    await stars({ n: 4, stars: 4, spread: [0, 1, 0, 1, 2], points: [{ point: 'GOOD_WORK', n: 3 }, { point: 'LATE', n: 1 }] });
    expect(screen.getByRole('img', { name: '4 of 5 stars' })).toBeTruthy();
    expect(screen.getByLabelText('5 stars: 2')).toBeTruthy();
    expect(screen.getByText('Good work').textContent).toBe('Good work3');
  });

  it('Plan and bills (P6 "Plan aur billing", V3-11; Phase 8.7): the free days, his own tools open, Featured only named; nothing to buy', async () => {
    const member = { fullName: 'Kala', role: 'VENDOR', status: 'DEMO', demo: { daysLeft: 3, totalDays: 7 }, rowsPerPage: 20 };
    await show(<MemberProvider value={member as never}><MyPlan /></MemberProvider>);
    expect(screen.getByText('3 days left', { exact: false })).toBeTruthy();
    expect(screen.getByText(/your shop is hidden until then/)).toBeTruthy();
    expect(screen.getByText('Enquiries, Call and WhatsApp')).toBeTruthy();
    expect(screen.getByText('Featured, and higher up near a property: with a plan').hasAttribute('data-part')).toBe(true);
    expect(screen.getByText('No bill yet')).toBeTruthy();
    cleanup();
    await show(<MemberProvider value={{ ...member, status: 'ACTIVE', demo: null } as never}><MyPlan /></MemberProvider>);
    // Paid places are not there before the payments (Part 11), also for a paying shop.
    expect(screen.getByText('Featured, and higher up near a property: comes later').hasAttribute('data-part')).toBe(true);
  });

  it('Home: first the shop, then what everybody sees', async () => {
    await show(<VendorHome />);
    expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/app/shop', '/app/enquiries', '/app/shop', '/app/services', '/app/old-work', '/app/ratings', '/app/agreements', '/app/plan']);
    expect(screen.getByRole('link', { name: /2$/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /^Enquiries.*3$/ })).toBeTruthy();
    cleanup();
    answer = { ...empty, publicId: 's1', name: 'Kala Interiors' };
    await show(<VendorHome />);
    expect(screen.getByRole('link', { name: 'See my shop' }).getAttribute('href')).toBe('/vendors/s1');
  });
});
