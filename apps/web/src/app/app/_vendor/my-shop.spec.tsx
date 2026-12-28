import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../../lib/api';
import { renderWithPrefs } from '../../../test-utils';
import { MyShop } from './MyShop';
import { VendorHome } from './VendorHome';
import type { OwnShop } from './vendor-types';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
const mocked = vi.mocked(api);
const many = (what: string, n: number) => Array.from({ length: n }, (_, i) => ({ id: `${what}${i}`, en: `${what} ${i}`, hi: null, gu: null }));
const empty: OwnShop = { publicId: null, name: null, city: 'Junagadh', address: null, opensAt: null, closesAt: null, closedDays: [], pin: null, photo: null, picture: null, categoryIds: [], areaIds: [], categories: many('Work', 13), areas: many('Area', 3) };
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

  it('Home: first the shop, then what everybody sees', async () => {
    await show(<VendorHome />);
    expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/app/shop', '/app/enquiries', '/app/shop', '/app/services', '/app/old-work', '/app/agreements']);
    expect(screen.getByRole('link', { name: /2$/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /^Enquiries.*3$/ })).toBeTruthy();
    cleanup();
    answer = { ...empty, publicId: 's1', name: 'Kala Interiors' };
    await show(<VendorHome />);
    expect(screen.getByRole('link', { name: 'See my shop' }).getAttribute('href')).toBe('/vendors/s1');
  });
});
