import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithPrefs } from '../../../test-utils';
import { PhoneChangesScreen, ShopBadgesScreen } from '../_admin/RequestsScreen';
import { type Member, MemberProvider } from '../member-context';
import type { TeamLine } from '../_tickets/ticket-types';
import { StaffHome } from './StaffHome';
import type { StaffToday } from './today-types';

const staff: Member = { id: 's1', fullName: 'Meena Joshi', email: 'm@example.com', role: 'STAFF', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights: ['members.phone', 'verify.vendor'] };
const who = { id: 'r1', fullName: 'Kiran Joshi', role: 'VENDOR', status: 'ACTIVE', city: 'Junagadh', askedAt: '2026-12-29T06:00:00.000Z', otherAccount: false, approved: null, outcome: null, decidedAt: null, decidedBy: null, reason: null, canGiveAgain: false };
const phone = { ...who, oldPhone: '+91 98••••3210', newPhone: '+91 91••••5678' };
const shop = { ...who, number: 'Kala Interiors, Station Road', shop: { id: 'v1', phone: '+91 98••••3210', categories: [] } };
let sent: string[];
let today: StaffToday;
const line: TeamLine = { id: 't1', number: 12, category: 'LISTING', priority: 'NORMAL', status: 'NEW', source: 'APP', member: { id: 'm1', name: 'Kiran Joshi', role: 'VENDOR', city: 'Junagadh' }, contact: null, at: '2026-12-29T06:00:00.000Z', askedAt: '2026-12-29T06:00:00.000Z', dueAt: null, sentTo: null, words: 'It does not open.', assigned: 'Meena Joshi' };

/** `wide` = the computer's table. */
const show = async (ui: React.ReactElement, member = staff, wide = true) => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: wide, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  renderWithPrefs(<MemberProvider value={member}>{ui}</MemberProvider>);
  await act(async () => {});
};
const tap = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
  await act(async () => {});
};

describe('Staff panel', () => {
  beforeEach(() => {
    sent = [];
    today = { todo: [{ kind: 'phone', n: 3, late: 2, oldest: new Date(Date.now() - 50 * 3_600_000).toISOString() }], mine: null, team: null };
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const path = String(url).replace('/api/v1', '');
      if (init?.method === 'POST') sent.push(path);
      const answer = path === '/staff/today' ? today : path.endsWith('/phone-changes/r1/number') ? { oldPhone: '+91 98765 43210', newPhone: '+91 91234 55678' } : path.endsWith('/shops/r1/number') ? { phone: '+91 98765 43210' } : { items: [path.includes('/shops') ? shop : phone], total: 1, nextCursor: null };
      return new Response(JSON.stringify(answer));
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('Home: what waits today, only the kinds of his rights, then his pages; a role without work says so', async () => {
    await show(<StaffHome />);
    const card = screen.getByRole('region', { name: 'To do today' });
    expect(within(card).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([['Phone changes2 late, oldest 2 days3', '/app/settings/phones']]);
    expect(screen.queryByRole('region', { name: 'Your pages' })).toBeNull();
    expect(screen.queryByText('My tickets')).toBeNull();
    cleanup();
    today = { ...today, todo: [{ kind: 'phone', n: 0, late: 0, oldest: null }] };
    await show(<StaffHome />, { ...staff, id: 's2', rights: ['members.phone', 'members.view'] });
    expect(screen.getByText('All done for today')).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Your pages' })).getAllByRole('link').map((a) => a.textContent)).toEqual(['MembersSearch, notes and calls']);
    cleanup();
    await show(<StaffHome />, { ...staff, rights: [] });
    expect(screen.getByText('No work here yet')).toBeTruthy();
  });

  it('his tickets with the time that is left, counted in support hours; it stands still when support is closed', async () => {
    // Tuesday 29/12/2026, 6:00 PM in India; one hour is left today.
    vi.useFakeTimers({ now: new Date('2026-12-29T12:30:00.000Z'), toFake: ['Date'] });
    const first: TeamLine[] = [
      { ...line, id: 'a', dueAt: '2026-12-29T10:30:00.000Z', priority: 'URGENT' },
      { ...line, id: 'b', dueAt: '2026-12-30T05:30:00.000Z' },
      { ...line, id: 'c', status: 'OPEN', askedAt: '2026-12-29T10:30:00.000Z' },
      { ...line, id: 'd', status: 'WAITING' },
    ];
    today = { todo: [], mine: { n: 9, first }, team: { free: 4, people: [{ id: 'p1', name: 'Ravi Dave', role: 'support', open: 6, late: 2, solved: 3 }, { id: 'p2', name: 'Asha Mehta', role: 'Night team', open: 0, late: 0, solved: 0 }] } };
    const lead = { ...staff, id: 's3', rights: ['tickets.work', 'tickets.lead'] };
    await show(<StaffHome />, lead);
    const rows = screen.getAllByRole('link').filter((a) => a.getAttribute('href')?.startsWith('/app/tickets/')).map((a) => a.textContent);
    expect(rows[0]).toContain('Late by 2 h');
    expect(rows[1]).toContain('2 h left');
    expect(rows[2]).toContain('Your turnWrote again 2 hours ago');
    expect(rows[3]).toContain('Waits for the member');
    expect(screen.queryByText(/stands still/)).toBeNull();
    expect(screen.getByRole('link', { name: 'My tickets: All 9' }).getAttribute('href')).toBe('/app/tickets?show=MINE');
    expect(screen.getByRole('link', { name: 'Give out' }).getAttribute('href')).toBe('/app/tickets?show=FREE');
    expect(screen.getByText('Ravi Dave').closest('li')?.textContent).toContain('Support Agent6 open2 late3 solved today');
    expect(screen.getByText('Asha Mehta').closest('li')?.textContent).toContain('Night team0 open0 solved today');
    cleanup();
    vi.setSystemTime(new Date('2026-12-29T16:00:00.000Z'));
    await show(<StaffHome />, lead);
    expect(screen.getAllByRole('link').map((a) => a.textContent).join(' ')).toContain('1 h left');
    expect(screen.getByText(/stands still/)).toBeTruthy();
    vi.useRealTimers();
  });

  it.each([true, false])('a number is short; "Show number" brings it in full (computer: %s)', async (wide) => {
    await show(<PhoneChangesScreen />, staff, wide);
    if (!wide) await tap('View: Kiran Joshi');
    expect(document.body.textContent).not.toContain('98765');
    await tap('Show number: Kiran Joshi');
    expect(sent).toEqual(['/admin/phone-changes/r1/number']);
    expect(screen.getAllByText('+91 91234 55678').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /^Show number/ })).toBeNull();
  });

  it('a shop: its number the same way; the test accounts are Super Admin\'s alone', async () => {
    await show(<ShopBadgesScreen />);
    expect(screen.queryByRole('button', { name: 'Test accounts' })).toBeNull();
    await tap('Show number: Kiran Joshi');
    expect(screen.getByText('+91 98765 43210')).toBeTruthy();
    cleanup();
    await show(<ShopBadgesScreen />, { ...staff, role: 'SUPER_ADMIN', rights: [] });
    expect(screen.queryByRole('button', { name: /^Show number/ })).toBeNull();
  });
});
