import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../../lib/api';
import { renderWithPrefs } from '../../../test-utils';
import type { LeadNumbers } from '../_leads/lead-types';
import { type Member, MemberProvider } from '../member-context';
import type { DeveloperBoardData, DeveloperReportData } from './board-types';
import { DeveloperBoard } from './DeveloperBoard';
import { DeveloperReport } from './DeveloperReport';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/app' }));

const none = { n: 0, value: 0, noPrice: 0 };
const board: DeveloperBoardData = {
  customers: { waiting: 1, notGiven: 0 }, visitsToday: 0, units: { free: 47, booked: 10, sold: 16 }, liveProjects: 1,
  projects: [{ id: 'p1', name: 'Gir Greens', free: 47, booked: 10, sold: 16, done: 60 }], sold: [{ month: '2026-12-01', n: 2, value: 8_000_000, noPrice: 0 }],
  money: { plan: 20_000_000, out: 25_000_000, in: 4_000_000 }, latest: [], next: [],
  partners: [{ id: 'a1', kind: 'INVEST', at: '2026-12-26T05:00:00.000Z', name: null, role: 'CUSTOMER', city: null, project: { id: 'p1', name: 'Gir Greens' }, details: { words: null, amount: null }, status: 'NEW', fresh: true }],
};
const counts = { sold: none, customers: 0, visits: 0, INVEST: 0, LAND: 0, out: 0, in: 0 };
const report: DeveloperReportData = {
  year: 2026, since: 2025,
  months: [{ month: '2026-04-01', ...counts, sold: { n: 2, value: 9_000_000, noPrice: 0 }, customers: 5, out: 700_000 }, { month: '2026-05-01', ...counts, INVEST: 3, in: 1_200_000 }],
  projects: [{ id: 'p1', name: 'Gir Greens', ...counts, sold: { n: 2, value: 9_000_000, noPrice: 0 }, customers: 5, INVEST: 3, out: 700_000, in: 1_200_000 }],
};
const waits: LeadNumbers = { waiting: 1, notGiven: 0, counts: { NEW: 1, CONTACTED: 0, CLOSED: 0 }, total: 1, others: { INVEST: 2, LAND: 0, SALE: 0, ASKED: 0, PAPERS: 1 } };
let data: { board: DeveloperBoardData; report: DeveloperReportData };
beforeEach(() => {
  data = { board, report };
  vi.mocked(api).mockImplementation(async (path) => ({ ok: true, data: (path === '/developer/dashboard' ? data.board : data.report) as never }));
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
});
afterEach(cleanup);
let n = 0;
const show = async (what: React.ReactNode) => {
  renderWithPrefs(<MemberProvider value={{ id: `d${n++}`, fullName: 'Jayesh Vora', email: 'j@example.com', role: 'DEVELOPER', status: 'ACTIVE', sessionKind: 'browser', demo: null } as Member}>{what}</MemberProvider>, { locale: 'en' });
  await act(async () => {});
};
const part = (name: string) => within(screen.getByRole('region', { name }));

describe('dashboard of a developer (Phase 7.9)', () => {
  it('who waits, each kind with its own page; plots with the work; more paid than planned is said', async () => {
    await show(<DeveloperBoard waits={waits} />);
    expect(screen.getByRole('link', { name: /^Investors ?2 ?new for you$/ }).getAttribute('href')).toBe('/app/enquiries?of=investors');
    expect(screen.getByRole('link', { name: /^Land owners ?0 ?nothing new$/ }).getAttribute('href')).toBe('/app/enquiries?of=owners');
    expect(part('Plots and units').getByText('60% done · 47 free')).toBeTruthy();
    const money = part('Money of my projects');
    expect(money.getByText('of ₹2 Cr planned')).toBeTruthy();
    expect(money.getByText('Paid more than came in')).toBeTruthy();
    // An account that is closed has no name; the person is still a person who asked.
    expect(part('Who asked last').getByRole('link', { name: /Investor · Gir Greens/ }).getAttribute('href')).toBe('/app/enquiries/partner/a1');
  });

  it('no sum "of planned" when a project has no plan, and no money card full of noughts', async () => {
    data.board = { ...board, money: { plan: null, out: 100_000, in: 0 } };
    await show(<DeveloperBoard waits={null} />);
    expect(part('Money of my projects').getByText('Paid so far')).toBeTruthy();
    cleanup();
    data.board = { ...board, money: null };
    await show(<DeveloperBoard waits={null} />);
    expect(part('Money of my projects').getByText(/Write down what you pay/)).toBeTruthy();
  });
});

describe('reports of a developer (Phase 7.9)', () => {
  it('phone: the whole year, a tap on a month shows only that month in every card', async () => {
    await show(<DeveloperReport />);
    const money = part('Money of my projects');
    expect(money.getByText('₹7,00,000')).toBeTruthy();
    expect(money.getByText('₹12,00,000')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^04\/2026/ }));
    expect(part('Money of my projects').queryByText('₹12,00,000')).toBeNull();
    expect(part('By project').getByText('Buyers 5, visits 0, investors 3')).toBeTruthy();
  });

  it('an empty year says so', async () => {
    data.report = { ...report, months: report.months.map((m) => ({ month: m.month, ...counts })), projects: [] };
    await show(<DeveloperReport />);
    expect(screen.getByText('Nothing in this year yet')).toBeTruthy();
  });
});
