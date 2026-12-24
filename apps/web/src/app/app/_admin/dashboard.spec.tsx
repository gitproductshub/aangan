import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithPrefs } from '../../../test-utils';
import { type Member, MemberProvider } from '../member-context';
import { Dashboard } from './Dashboard';
import { type DashboardData, todoPage, type TodoKind } from './dashboard-types';

const day = (n: number) => new Date(Date.UTC(2026, 10, 25 + n)).toISOString().slice(0, 10);
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const line = (kind: TodoKind, i: number) => ({ id: `${kind}-${i}`, kind, memberId: `m-${kind}-${i}`, fullName: `${kind} person ${i}`, email: 'full.address@example.com', role: 'BROKER' as const, city: 'Junagadh', at: ago(2) });
const data: DashboardData = {
  total: 100,
  newThisWeek: 7,
  active: 60,
  held: 2,
  demo: { running: 10, ending: 1, ended: 5 },
  roles: { CUSTOMER: 50, BROKER: 30, BUILDER: 10, DEVELOPER: 5, VENDOR: 5 },
  cities: ['Junagadh', 'Rajkot', 'Veraval', 'Keshod', 'Una', 'Mangrol'].map((city, i) => ({ city, members: 20 - i })),
  otherCities: 0,
  joined: Array.from({ length: 30 }, (_, i) => ({ day: day(i), members: i % 3 })),
  todo: { counts: { account: 8, rera: 0, phone: 1, demo: 0 }, late: { account: 6, rera: 0, phone: 1, demo: 0 }, oldest: { account: ago(2), rera: null, phone: ago(2), demo: null }, first: [...Array.from({ length: 6 }, (_, i) => line('account', i)), line('phone', 0)] },
  newest: [],
  changes: [],
};
let admin = 0;
const NONE = { account: 0, rera: 0, phone: 0, demo: 0 };
const show = (answer: DashboardData, wide = false) => {
  window.matchMedia = vi.fn().mockImplementation(() => ({ matches: wide, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify(answer)));
  const member: Member = { id: `admin-${++admin}`, fullName: 'Admin', email: 'a@example.com', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20 };
  renderWithPrefs(<MemberProvider value={member}><Dashboard /></MemberProvider>, { locale: 'en' });
};

describe('Super Admin dashboard (Phase 2.7)', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('computer: only the kinds that wait have a tab; a line opens its item; "View all" follows the tab', async () => {
    show(data, true);
    const tabs = within(await screen.findByRole('group', { name: 'To do today' }));
    expect(tabs.getAllByRole('button').map((b) => b.textContent)).toEqual(['All9', 'New accounts8', 'Phone1']);
    expect(screen.getByRole('link', { name: /^View all 9/ }).getAttribute('href')).toBe('/app/todo');
    fireEvent.click(tabs.getByRole('button', { name: /Phone/ }));
    expect(screen.getByRole('link', { name: 'Review: phone person 0' }).getAttribute('href')).toBe('/app/settings/phones?open=phone-0');
    expect(screen.queryByText('account person 0')).toBeNull();
    expect(screen.getByRole('link', { name: /^View all 1/ }).getAttribute('href')).toBe('/app/settings/phones');
  });

  it('nothing waits: "All done for today", no tabs, no lines', async () => {
    const empty = { ...data, todo: { counts: NONE, late: NONE, oldest: { account: null, rera: null, phone: null, demo: null }, first: [] } };
    show(empty, true);
    expect(await screen.findByText('New work comes here by itself.')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'To do today' })).toBeNull();
    cleanup();
    show(empty);
    expect(await screen.findByText('All done for today')).toBeTruthy();
    expect(screen.getByText('New work will show up here.')).toBeTruthy();
    expect(screen.queryByText(/late/)).toBeNull();
  });

  /** The lines of the card on a phone: all texts of a line together, and where it leads. */
  const lines = () => [...document.querySelectorAll('section:has(h2) ul a')].slice(0, 4).filter((a) => /approvals|settings/.test(a.getAttribute('href') ?? '')).map((a) => [a.textContent, a.getAttribute('href')]);

  it('phone with 1 item: his name and the time', async () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 3);
    const demo = { ...line('demo', 0), fullName: 'Vendor Test', at: tomorrow.toISOString() };
    show({ ...data, todo: { counts: { ...NONE, demo: 1 }, late: NONE, oldest: { account: null, rera: null, phone: null, demo: demo.at }, first: [demo] } });
    expect(await screen.findByText('1 thing is waiting')).toBeTruthy();
    expect(lines()).toEqual([['Demos endingVendor Test, in 3 days1', '/app/settings/demo?show=ending']]);
  });

  it('phone with 200 items: one line per kind, the oldest late kind first, demos last; the pill shows only the late ones', async () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const at = { account: ago(2), rera: ago(3), phone: ago(0.1), demo: tomorrow.toISOString() };
    const first = (['rera', 'account', 'phone', 'demo'] as const).map((kind) => ({ ...line(kind, 0), at: at[kind] }));
    show({ ...data, todo: { counts: { account: 150, rera: 22, phone: 10, demo: 18 }, late: { account: 12, rera: 1, phone: 0, demo: 0 }, oldest: at, first } });
    expect(await screen.findByText('200 things are waiting')).toBeTruthy();
    expect(screen.queryByText(/View all 200/)).toBeNull();
    expect(lines()).toEqual([
      ['RERA numbers1 late, oldest 3 days22', '/app/settings/rera'],
      ['New accounts12 late, oldest 2 days150', '/app/approvals'],
      ['Phone changesOldest 2 hours10', '/app/settings/phones'],
      ['Demos endingFirst one tomorrow18', '/app/settings/demo?show=ending'],
    ]);
    fireEvent.click(screen.getByRole('button', { name: '13 late' }));
    expect(screen.getByText('13 things are late')).toBeTruthy();
    expect(lines()).toEqual([
      ['RERA numbersrera person 0, 3 days1', '/app/settings/rera?late=1'],
      ['New accounts12 late, oldest 2 days12', '/app/approvals?late=1'],
    ]);
    expect(todoPage('phone', true)).toBe('/app/settings/phones?late=1');
    fireEvent.click(screen.getByRole('button', { name: '13 late' }));
    expect(lines()).toHaveLength(4);
  });

  it('cities: the four biggest, the others in one line that opens in place', async () => {
    show(data);
    fireEvent.click(await screen.findByRole('button', { name: 'City' }));
    expect(screen.getByRole('link', { name: /^Junagadh/ }).getAttribute('href')).toBe('/app/members?city=Junagadh');
    expect(screen.queryByText('Mangrol')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Other cities/ }));
    expect(screen.getByRole('link', { name: /^Mangrol/ })).toBeTruthy();
  });
});
