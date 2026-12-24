import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithPrefs } from '../../../test-utils';
import { type Member, MemberProvider } from '../member-context';
import { Dashboard } from './Dashboard';
import type { DashboardData, TodoKind } from './dashboard-types';

const day = (n: number) => new Date(Date.UTC(2026, 10, 25 + n)).toISOString().slice(0, 10);
const line = (kind: TodoKind, i: number) => ({ id: `${kind}-${i}`, kind, memberId: `m-${kind}-${i}`, fullName: `${kind} person ${i}`, email: 'full.address@example.com', role: 'BROKER' as const, city: 'Junagadh', at: new Date(Date.now() - 2 * 86_400_000).toISOString() });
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
  todo: { counts: { account: 8, rera: 0, phone: 1, demo: 0 }, first: [...Array.from({ length: 6 }, (_, i) => line('account', i)), line('phone', 0)] },
  newest: [],
  changes: [],
};
let admin = 0;
const show = (answer: DashboardData) => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify(answer)));
  const member: Member = { id: `admin-${++admin}`, fullName: 'Admin', email: 'a@example.com', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20 };
  renderWithPrefs(<MemberProvider value={member}><Dashboard /></MemberProvider>, { locale: 'en' });
};

describe('Super Admin dashboard (Phase 2.7)', () => {
  beforeEach(() => {
    window.matchMedia = vi.fn().mockImplementation(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('only the kinds that wait have a tab; a line opens its item; "View all" follows the tab', async () => {
    show(data);
    const tabs = within(await screen.findByRole('group', { name: 'To do today' }));
    expect(tabs.getAllByRole('button').map((b) => b.textContent)).toEqual(['All9', 'New accounts8', 'Phone1']);
    expect(screen.getByRole('link', { name: /^View all 9/ }).getAttribute('href')).toBe('/app/todo');
    fireEvent.click(tabs.getByRole('button', { name: /Phone/ }));
    expect(screen.getByRole('link', { name: /phone person 0/ }).getAttribute('href')).toBe('/app/settings/phones?open=phone-0');
    expect(screen.queryByText('account person 0')).toBeNull();
    expect(screen.getByRole('link', { name: /^View all 1/ }).getAttribute('href')).toBe('/app/settings/phones');
  });

  it('nothing waits: "All done for today", no tabs', async () => {
    show({ ...data, todo: { counts: { account: 0, rera: 0, phone: 0, demo: 0 }, first: [] } });
    expect(await screen.findByText('All done for today')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'To do today' })).toBeNull();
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
