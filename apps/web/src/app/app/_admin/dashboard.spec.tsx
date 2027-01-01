import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithPrefs } from '../../../test-utils';
import { type Member, MemberProvider } from '../member-context';
import { addDays, dayDate, monthName, todayDay } from '../../../lib/date';
import { Dashboard } from './Dashboard';
import { type DashboardData, todoPage, type TodoKind } from './dashboard-types';

const day = (n: number) => addDays(todayDay(), n - 29);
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
  leads: Array.from({ length: 30 }, (_, i) => ({ day: day(i), leads: 2 })),
  site: { banners: 0, events: 0, featured: 0, first: [] },
  todo: { counts: { account: 8, listing: 0, project: 0, ticket: 0, complaint: 0, rera: 0, shop: 0, review: 0, locker: 0, payment: 0, ad: 0, phone: 1, demo: 0 }, late: { account: 6, listing: 0, project: 0, ticket: 0, complaint: 0, rera: 0, shop: 0, review: 0, locker: 0, payment: 0, ad: 0, phone: 1, demo: 0 }, oldest: { account: ago(2), listing: null, project: null, ticket: null, complaint: null, rera: null, shop: null, review: null, locker: null, payment: null, ad: null, phone: ago(2), demo: null }, first: [...Array.from({ length: 6 }, (_, i) => line('account', i)), line('phone', 0)] },
  newest: [],
  changes: [],
};
let admin = 0;
const NONE = { account: 0, listing: 0, project: 0, ticket: 0, complaint: 0, rera: 0, shop: 0, review: 0, locker: 0, payment: 0, ad: 0, phone: 0, demo: 0 };
const NO_LISTINGS = { counts: {}, total: 0, purposes: { SELL: 0, RENT: 0 }, fresh: 0, oldestWaitingAt: null, types: [], otherTypes: 0, areas: [], otherAreas: 0, newest: [] };
/** What was asked of the server, and what it answers. */
const asked: { path: string; method: string; body?: unknown }[] = [];
const show = (answer: DashboardData, wide = false, others: (path: string) => unknown = () => undefined) => {
  asked.length = 0;
  window.matchMedia = vi.fn().mockImplementation(() => ({ matches: wide, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const path = String(url).replace('/api/v1/admin/', '');
    asked.push({ path, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined });
    return new Response(JSON.stringify(others(path) ?? (path === 'notes' ? [] : path.startsWith('listings/numbers') ? NO_LISTINGS : answer)));
  });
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
    const empty = { ...data, todo: { counts: NONE, late: NONE, oldest: { account: null, listing: null, project: null, ticket: null, complaint: null, rera: null, shop: null, review: null, locker: null, payment: null, ad: null, phone: null, demo: null }, first: [] } };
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
    show({ ...data, todo: { counts: { ...NONE, demo: 1 }, late: NONE, oldest: { account: null, listing: null, project: null, ticket: null, complaint: null, rera: null, shop: null, review: null, locker: null, payment: null, ad: null, phone: null, demo: demo.at }, first: [demo] } });
    expect(await screen.findByText('1 thing is waiting')).toBeTruthy();
    expect(lines()).toEqual([['Demos endingVendor Test, in 3 days1', '/app/settings/demo?show=ending']]);
  });

  it('phone with 200 items: one line per kind, the oldest late kind first, demos last; the pill shows only the late ones', async () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const at = { account: ago(2), listing: null, project: null, ticket: null, complaint: null, rera: ago(3), shop: null, review: null, locker: null, payment: null, ad: null, phone: ago(0.1), demo: tomorrow.toISOString() };
    const first = (['rera', 'account', 'phone', 'demo'] as const).map((kind) => ({ ...line(kind, 0), at: at[kind] }));
    show({ ...data, todo: { counts: { account: 150, listing: 0, project: 0, ticket: 0, complaint: 0, rera: 22, shop: 0, review: 0, locker: 0, payment: 0, ad: 0, phone: 10, demo: 18 }, late: { account: 12, listing: 0, project: 0, ticket: 0, complaint: 0, rera: 1, shop: 0, review: 0, locker: 0, payment: 0, ad: 0, phone: 0, demo: 0 }, oldest: at, first } });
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

  it('a day of the calendar shows the work of that day; "Today" goes back (Phase 2.8)', async () => {
    const tomorrow = addDays(todayDay(), 1);
    const one = { counts: { ...NONE, demo: 1 }, late: NONE, oldest: { account: null, listing: null, project: null, ticket: null, complaint: null, rera: null, shop: null, review: null, locker: null, payment: null, ad: null, phone: null, demo: ago(-1) }, first: [{ ...line('demo', 7), at: ago(-1) }] };
    show(data, true, (path) => (path === `todo/day?day=${tomorrow}` ? one : undefined));
    await screen.findByRole('heading', { name: 'To do today' });
    const week = () => screen.getByRole('group', { name: 'Days of the week' });
    if (!within(week()).queryByRole('button', { name: new RegExp(dayDate(tomorrow)) })) fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
    fireEvent.click(within(week()).getByRole('button', { name: new RegExp(dayDate(tomorrow)) }));
    expect(await screen.findByRole('heading', { name: `To do on ${dayDate(tomorrow)}` })).toBeTruthy();
    expect(await screen.findByText('demo person 7')).toBeTruthy();
    expect(screen.queryByText('account person 0')).toBeNull();
    expect(screen.getByRole('link', { name: /^View all 1/ }).getAttribute('href')).toBe(`/app/todo?day=${tomorrow}`);
    fireEvent.click(screen.getByRole('button', { name: 'Today' }));
    expect(screen.getByRole('heading', { name: 'To do today' })).toBeTruthy();
    expect(screen.getByText('account person 0')).toBeTruthy();
  });

  it('picker of one day: month and year in their own grids, 2026 to 2126 (Phase 2.8)', async () => {
    show(data);
    fireEvent.click(await screen.findByRole('button', { name: monthName(todayDay(), 'en', 'long') }));
    const card = within(screen.getByRole('dialog', { name: 'Choose day' }));
    fireEvent.click(card.getByRole('button', { name: todayDay().slice(0, 4) }));
    expect(screen.getByRole('dialog', { name: 'Choose year' })).toBeTruthy();
    expect(card.getByRole('button', { name: '2126' })).toBeTruthy();
    expect(card.queryByRole('button', { name: '2127' })).toBeNull();
    fireEvent.click(card.getByRole('button', { name: '2030' }));
    fireEvent.click(card.getByRole('button', { name: monthName(todayDay(), 'en', 'long') }));
    fireEvent.click(card.getByRole('button', { name: 'Feb' }));
    fireEvent.click(card.getByRole('button', { name: '28/02/2030' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(asked.map((a) => a.path)).toContain('todo/day?day=2030-02-28');
  });

  it('From - To: first tap From, second To, "Show" asks for these days, "Clear" = the last 7 days (Phase 2.8)', async () => {
    const [from, to] = [`${todayDay().slice(0, 7)}-01`, todayDay()];
    show(data, true, (path) => (path.startsWith('dashboard/joined') ? { by: 'day', days: [{ day: from, members: 41 }] } : undefined));
    const button = await screen.findByRole('button', { name: `Choose dates: ${dayDate(day(23))} – ${dayDate(to)}` });
    expect(await screen.findByText('8 joined')).toBeTruthy();
    fireEvent.click(button);
    const card = within(screen.getByRole('dialog'));
    fireEvent.click(card.getByRole('button', { name: dayDate(from) }));
    fireEvent.click(card.getByRole('button', { name: dayDate(to) }));
    fireEvent.click(card.getByRole('button', { name: 'Show' }));
    expect(await screen.findByText('41 joined')).toBeTruthy();
    expect(asked.map((a) => a.path)).toContain(`dashboard/joined?from=${from}&to=${to}`);
    fireEvent.click(screen.getByRole('button', { name: /^Choose dates/ }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Clear' }));
    expect(screen.getByText('8 joined')).toBeTruthy();
  });

  it('My notes: the number on the button, write, tick with "Undo" (Phase 2.8)', async () => {
    let notes = [{ id: 'n1', text: 'Call the bank', at: ago(1) }];
    show(data, false, (path) => (path === 'notes' ? notes : undefined));
    fireEvent.click(await screen.findByRole('button', { name: 'My notes: 1' }));
    const card = within(screen.getByRole('dialog', { name: 'My notes' }));
    const save = card.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(card.getByRole('textbox', { name: /Write a note/ }), { target: { value: 'Print cards' } });
    notes = [{ id: 'n2', text: 'Print cards', at: ago(0) }, ...notes];
    fireEvent.click(save);
    expect(await card.findByText('Print cards')).toBeTruthy();
    expect(asked).toContainEqual({ path: 'notes', method: 'POST', body: { text: 'Print cards' } });
    notes = notes.slice(0, 1);
    fireEvent.click(card.getByRole('checkbox', { name: 'Done: Call the bank' }));
    expect(card.getByRole('checkbox', { name: 'Done: Call the bank' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('button', { name: 'My notes: 1' })).toBeTruthy();
    notes = [...notes, { id: 'n1', text: 'Call the bank', at: ago(1) }];
    fireEvent.click(card.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByRole('button', { name: 'My notes: 2' })).toBeTruthy();
    expect(asked.map((a) => a.path)).toEqual(expect.arrayContaining(['notes/n1/done', 'notes/n1/back']));
  });

  it('enquiries of 7 or 30 days, and what stands on the website (Phase 10.14)', async () => {
    const in3 = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const site = { banners: 1, events: 2, featured: 4, first: [{ id: 'b', kind: 'banner' as const, title: { en: 'Shanti Homes', hi: null, gu: null }, startsAt: null, endsAt: null }, { id: 'e', kind: 'event' as const, title: { en: 'Property expo', hi: null, gu: null }, startsAt: ago(1), endsAt: in3 }] };
    show({ ...data, site }, true);
    expect(await screen.findByText('14 enquiries')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '30 days' }));
    expect(screen.getByText('60 enquiries')).toBeTruthy();
    expect(screen.getByText('Banners: 1, events: 2')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Shanti Homes/ }).getAttribute('href')).toBe('/app/banner');
    expect(screen.getByRole('link', { name: /Property expo/ }).textContent).toContain(`Now, until ${dayDate(addDays(todayDay(), 3))}`);
    expect(screen.getByRole('link', { name: /4 featured now/ }).getAttribute('href')).toBe('/app/featured');
    cleanup();
    show(data);
    expect(await screen.findByText('No banner and no event yet')).toBeTruthy();
  });
});
