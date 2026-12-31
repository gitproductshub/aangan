import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../../lib/api';
import { renderWithPrefs } from '../../../test-utils';
import { MyPlan } from '../_help/MyPlan';
import { MemberProvider, type Member } from '../member-context';
import { type CompanyBoardData, type CompanyReportData, heightOf } from './board-types';
import { CompanyBoard } from './CompanyBoard';
import { CompanyReport } from './CompanyReport';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/app' }));

const none = { n: 0, value: 0, noPrice: 0 };
const board: CompanyBoardData = {
  customers: { waiting: 3, notGiven: 1 }, visitsToday: 2, units: { free: 24, booked: 6, sold: 30 }, liveProjects: 2,
  projects: [{ id: 'p1', name: 'Shanti Heights', free: 24, booked: 6, sold: 30 }, { id: 'p2', name: 'Shanti Plaza', free: 0, booked: 0, sold: 0 }],
  sold: [{ month: '2026-11-01', n: 1, value: 4_500_000, noPrice: 0 }, { month: '2026-12-01', n: 2, value: 8_000_000, noPrice: 1 }], latest: [], next: [],
};
const month = (m: string, sold = none, customers = 0, visits = 0) => ({ month: m, sold, customers, visits });
const report: CompanyReportData = {
  year: 2026, since: 2025, months: [month('2026-04-01', { n: 2, value: 9_000_000, noPrice: 0 }, 5, 3), month('2026-05-01', none, 1)],
  projects: [{ id: 'p1', name: 'Shanti Heights', sold: { n: 2, value: 9_000_000, noPrice: 0 }, customers: 6, visits: 3 }],
  people: [{ id: 'u1', name: 'Kiran Vyas', role: 'SALES', sold: { n: 2, value: 9_000_000, noPrice: 0 }, customers: 4, visits: 3 }, { id: null, name: null, role: null, sold: none, customers: 2, visits: 0 }],
  from: { ASKED: 4, OWN: 1, BROKER: 1 },
};
let data: { board: CompanyBoardData; report: CompanyReportData };
let asked: string[];
const wide = (on: boolean) => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: on, addEventListener: vi.fn(), removeEventListener: vi.fn() });
};
beforeEach(() => {
  data = { board, report };
  asked = [];
  vi.mocked(api).mockImplementation(async (path) => {
    asked.push(path);
    return { ok: true, data: (path === '/my-plan/choices' ? [] : path.startsWith('/my-bills?') ? { items: [], total: 0, nextCursor: null } : path === '/builder/dashboard' ? data.board : data.report) as never };
  });
  wide(false);
});
afterEach(cleanup);
let n = 0;
const show = async (what: React.ReactNode, more: Partial<Member> = {}) => {
  renderWithPrefs(<MemberProvider value={{ id: `b${n++}`, fullName: 'Hitesh Shah', email: 'h@example.com', role: 'BUILDER', status: 'ACTIVE', sessionKind: 'browser', demo: null, ...more } as Member}>{what}</MemberProvider>, { locale: 'en' });
  await act(async () => {});
};
const links = () => screen.getAllByRole('link').map((l) => l.getAttribute('href'));

describe('dashboard of a builder (Phase 6.9)', () => {
  it('the owner: what waits, units left, what was sold; a tap on a month shows only that one', async () => {
    await show(<CompanyBoard papers={4} />);
    expect(links()).toEqual(['/app/enquiries', '/app/visits', '/app/enquiries?show=free', '/app/agreements', '/app/projects', '/app/projects/p1/units', '/app/projects/p2/units', '/app/reports']);
    expect(screen.getByRole('link', { name: /^Agreements waiting ?4$/ })).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Units' })).getByText('of 60 are free', { exact: false })).toBeTruthy();
    expect(screen.getByText('No units added yet')).toBeTruthy();
    const sold = within(screen.getByRole('region', { name: 'Sold in 6 months' }));
    expect(sold.getByText('₹1.25 Cr')).toBeTruthy();
    expect(sold.getByText('1 without a price, not in the sum')).toBeTruthy();
    fireEvent.click(sold.getByRole('button', { name: '11/2026: 1 sold, ₹45 L' }));
    expect(sold.getByText('₹45 L')).toBeTruthy();
  });

  it('a manager has no agreements; Sales no sums of the company and nothing to give', async () => {
    await show(<CompanyBoard papers={null} />, { team: { role: 'MANAGER', company: 'Shanti' } });
    expect(links()).not.toContain('/app/agreements');
    expect(screen.getByRole('link', { name: /^Units free ?24$/ })).toBeTruthy();
    cleanup();
    data.board = { ...board, sold: null };
    await show(<CompanyBoard papers={null} />, { team: { role: 'SALES', company: 'Shanti' } });
    expect(links().slice(0, 3)).toEqual(['/app/enquiries', '/app/visits', '/app/projects']);
    expect(screen.queryByText('Sold in 6 months')).toBeNull();
  });

  it('nothing Live yet: says what to do; units without a price are columns by number', async () => {
    data.board = { ...board, liveProjects: 0, projects: [], units: { free: 0, booked: 0, sold: 0 } };
    await show(<CompanyBoard papers={0} />);
    expect(screen.getByText('No project is Live yet')).toBeTruthy();
    const free = [{ n: 2, value: 0, noPrice: 2 }];
    expect(free.map(heightOf(free))).toEqual([2]);
  });
});

describe('sales report of a builder (Phase 6.9)', () => {
  it('phone: the year, one month after a tap, projects, people and where they came from', async () => {
    await show(<CompanyReport />);
    expect(screen.getByText('2026-27')).toBeTruthy();
    expect(screen.getAllByText('₹90 L')).toHaveLength(3);
    expect(screen.getByText('Without a person')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'What each broker brought' }).getAttribute('href')).toBe('/app/brokers');
    fireEvent.click(screen.getByRole('button', { name: '05/2026: 0 sold' }));
    expect(screen.getAllByText('₹90 L')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Year before' }));
    await act(async () => {});
    expect(asked.at(-1)).toBe('/builder/reports?year=2025');
  });

  it('computer: a line for every month and the sum; a manager has no way to the brokers', async () => {
    wide(true);
    await show(<CompanyReport />, { team: { role: 'MANAGER', company: 'Shanti' } });
    const rows = screen.getAllByRole('row');
    expect(rows).toHaveLength(4);
    expect(rows[3]?.textContent).toContain('Total₹90 L');
    expect(screen.queryByRole('link', { name: 'What each broker brought' })).toBeNull();
  });
});

describe('plan and bills of a builder (Phase 6.9)', () => {
  it('the owner sees the free days, what is open and the bills; the team only whose plan it is', async () => {
    await show(<MyPlan />, { status: 'DEMO', demo: { daysLeft: 9, totalDays: 14 } as never });
    expect(screen.getByText('9 days left')).toBeTruthy();
    expect(screen.getByText('Brokers: only a glimpse, share with 1 or 2')).toBeTruthy();
    expect(screen.getByText('No bill yet')).toBeTruthy();
    cleanup();
    await show(<MyPlan />, { team: { role: 'SALES', company: 'Shanti' } });
    expect(screen.getByText('The plan is with the owner')).toBeTruthy();
    expect(screen.queryByText('My bills')).toBeNull();
  });
});
