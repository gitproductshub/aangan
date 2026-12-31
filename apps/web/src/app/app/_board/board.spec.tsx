import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../../i18n/messages';
import { api } from '../../../lib/api';
import { renderWithPrefs } from '../../../test-utils';
import { MyPlan } from '../_help/MyPlan';
import { MemberProvider, type Member } from '../member-context';
import { Board } from './Board';
import { type BoardData, lastOf, type MonthFigures, stepOf, tickText, trendOf } from './board-types';
import { ReportsScreen } from './ReportsScreen';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/app' }));
const t = MESSAGES.en.brokerHome;
const board: BoardData = {
  period: 'month', year: 2026, since: 2024, earned: [106_000, 53_000], points: [0, 53_000, 106_000].map((amount, i) => ({ day: `2026-${10 + i}-01`, amount })),
  stats: { enquiries: [3, 1], visits: [2, 2], listings: [1, 4], deals: [0, 0] }, fees: { total: 200_000, came: 106_000 }, recent: [], top: null,
};
const none = { n: 0, fee: 0 };
const month = (n: number, more: Partial<MonthFigures> = {}): MonthFigures => ({ month: `2026-${String(n).padStart(2, '0')}-01`, earned: 0, enquiries: 0, visits: 0, listings: 0, customers: 0, agreements: 0, deals: { BUY: none, SELL: none, RENT: none }, ...more });
let asked: string[];
let months: MonthFigures[];
const wide = (on: boolean) => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: on, addEventListener: vi.fn(), removeEventListener: vi.fn() });
};
beforeEach(() => {
  asked = [];
  months = [month(4, { earned: 40_000, customers: 2, deals: { BUY: { n: 1, fee: 45_000 }, SELL: none, RENT: none } }), month(5, { earned: 9_000, customers: 1, deals: { BUY: none, SELL: none, RENT: { n: 2, fee: 9_000 } } })];
  vi.mocked(api).mockImplementation(async (path) => {
    asked.push(path);
    const data = path === '/my-plan/choices' ? [] : path.startsWith('/my-bills?') ? { items: [], total: 0, nextCursor: null } : path.startsWith('/broker/dashboard') ? { ...board, period: /period=(\w+)/.exec(path)?.[1] } : path.startsWith('/broker/reports') ? { year: 2025, since: 2024, months, asked: [] } : { items: [{ id: 'c', name: 'Savita', phone: '9876501234', purpose: 'SELL', type: null, areaText: null, bhk: null, max: null }] };
    return { ok: true, data: data as never };
  });
  wide(false);
});
afterEach(cleanup);
const broker = (more: Partial<Member> = {}) => ({ id: 'b1', fullName: 'Kiran Vyas', email: 'k@example.com', role: 'BROKER', status: 'ACTIVE', sessionKind: 'browser', demo: null, ...more }) as Member;
const show = async (what: React.ReactNode, member = broker()) => {
  renderWithPrefs(<MemberProvider value={member}>{what}</MemberProvider>, { locale: 'en' });
  await act(async () => {});
};

describe('dashboard of a broker (locked Panel-UI, Phase 5.9)', () => {
  it('compares with the time before, never with nothing', () => {
    const say = (more: Partial<BoardData>) => trendOf({ ...board, ...more }, t)?.text;
    expect(say({})).toBe('↑ 100% vs last month');
    expect(say({ earned: [30_000, 60_000], period: 'today' })).toBe('↓ 50% vs yesterday');
    expect(say({ earned: [30_000, 60_000], period: 'year' })).toBe('↓ 50% vs 2025');
    expect(say({ earned: [0, 0] })).toBe('No earnings yet');
    expect(say({ earned: [5, 0], period: 'year', year: 2024 })).toBe('Your first year');
    expect(say({ earned: [5, 0] })).toBeUndefined();
  });

  it('even steps beside the chart; the line ends today', () => {
    expect([0, 106_000, 700_000, 9_000_000].map(stepOf)).toEqual([1000, 50_000, 250_000, 5_000_000]);
    expect([0, 2500, 100_000, 15_000_000].map(tickText)).toEqual(['0', '2.5k', '1L', '1.5Cr']);
    expect(lastOf({ ...board, points: [...board.points, { day: '2027-01-01', amount: null }] })).toBe(2);
  });

  it('phone: a tap on a bar shows its amount; another time asks the server; call opens the newest customers', async () => {
    await show(<Board />);
    const hero = screen.getByRole('region', { name: 'This month’s earnings' });
    expect(within(hero).getAllByText('₹1,06,000')).toHaveLength(2);
    fireEvent.click(within(hero).getByRole('button', { name: 'Nov ₹53,000' }));
    expect(within(hero).getAllByText('₹53,000')).toHaveLength(1);
    expect(screen.getByRole('img', { name: '2 more than before' })).toBeTruthy();
    expect(screen.getByRole('img', { name: '3 less than before' })).toBeTruthy();
    fireEvent.click(within(hero).getByRole('button', { name: 'Week' }));
    await act(async () => {});
    expect(asked.at(-1)).toBe('/broker/dashboard?period=week');
    fireEvent.click(screen.getByRole('button', { name: 'Call' }));
    await act(async () => {});
    expect(within(screen.getByRole('dialog')).getByRole('link', { name: /Savita/ }).getAttribute('href')).toBe('tel:+919876501234');
  });

  it('computer: how much of the commission came', async () => {
    wide(true);
    await show(<Board />, broker({ id: 'b2' }));
    expect(screen.getByText('Closed deals ₹2,00,000')).toBeTruthy();
    expect(screen.getByText('53%')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Dec ₹1,06,000' }).getAttribute('aria-pressed')).toBe('true');
  });
});

describe('reports of a broker (P4 Baaki, Phase 5.9)', () => {
  it('phone: the whole year, and one month after a tap; a buyer and a tenant are never one sum', async () => {
    await show(<ReportsScreen />);
    expect(screen.getByText('2025-26')).toBeTruthy();
    expect(screen.getByText('01/04/2025 to 31/03/2026')).toBeTruthy();
    expect(screen.getByText('₹49,000')).toBeTruthy();
    expect(screen.getByText('Commission ₹45,000')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '05/2026 ₹9,000' }));
    expect(screen.getByText('₹9,000')).toBeTruthy();
    expect(screen.queryByText('Commission ₹45,000')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: MESSAGES.en.brokerReport.prev }));
    await act(async () => {});
    expect(asked.at(-1)).toBe('/broker/reports?year=2024');
  });

  it('computer: a line for every month and the sum', async () => {
    wide(true);
    await show(<ReportsScreen />);
    const rows = screen.getAllByRole('row');
    expect(rows).toHaveLength(4);
    expect(rows[3]?.textContent).toContain('Total₹49,000');
  });

  it('a year with nothing says what to do', async () => {
    months = [month(4)];
    await show(<ReportsScreen />);
    expect(screen.getByText('Nothing in this year yet')).toBeTruthy();
    expect(screen.getByRole('link', { name: /deal/i }).getAttribute('href')).toBe('/app/deals/add');
  });
});

describe('plan of a broker (P4 Baaki, V3-11)', () => {
  it('free days with what is open; the network only a glimpse', async () => {
    await show(<MyPlan />, broker({ status: 'DEMO', demo: { daysLeft: 1, totalDays: 7 } }));
    expect(screen.getByText(MESSAGES.en.brokerPlan.leftOne, { exact: false })).toBeTruthy();
    expect(screen.getByText(MESSAGES.en.brokerPlan.glimpse)).toBeTruthy();
    expect(screen.getByText('No bill yet')).toBeTruthy();
  });

  it('active: everything', async () => {
    await show(<MyPlan />);
    expect(screen.getByText(MESSAGES.en.brokerPlan.full)).toBeTruthy();
    expect(screen.queryByText(MESSAGES.en.brokerPlan.glimpse)).toBeNull();
  });
});
