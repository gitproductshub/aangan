import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../../../i18n/en';
import { api } from '../../../lib/api';
import { renderWithPrefs } from '../../../test-utils';
import { type Member, MemberProvider } from '../member-context';
import { testName } from '../TestBar';
import { BuilderHome } from './BuilderHome';
import { OutOfTeam } from './OutOfTeam';
import { TeamScreen } from './TeamScreen';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => '/app/team' }));
const mocked = vi.mocked(api);
const person = (more: object) => ({ id: 'p1', name: 'Kiran Vyas', email: 'kiran@example.com', role: 'SALES', state: 'IN', since: '2026-12-27T06:00:00.000Z', change: true, me: false, ...more });
let sent: [string, unknown][];
let answers: Record<string, unknown>;
const show = async (screenOf: React.ReactNode, team?: Member['team']) => {
  renderWithPrefs(<MemberProvider value={{ role: 'BUILDER', status: 'ACTIVE', rowsPerPage: 20, team } as never}>{screenOf}</MemberProvider>, { locale: 'en' });
  await act(async () => {});
};
const click = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole('button', { name })));

beforeEach(() => {
  sent = [];
  answers = { '/agreements/numbers': { waiting: 2, sent: 0, active: 0, old: 0 }, '/builder/projects/summary': { counts: { DRAFT: 0, WAITING: 0, LIVE: 1, REJECTED: 0 }, company: true, videoMinutes: 4 }, '/builder/dashboard': { customers: { waiting: 0, notGiven: 0 }, visitsToday: 0, units: { free: 0, booked: 0, sold: 0 }, projects: [], liveProjects: 0, sold: null, latest: [], next: [] } };
  mocked.mockImplementation(async (path, init) => {
    if (init?.method === 'POST') {
      sent.push([path, init.body]);
      return { ok: true, data: { sent: true } } as never;
    }
    return { ok: true, data: answers[path.split('?')[0]!] ?? null } as never;
  });
});
afterEach(cleanup);

describe('The team of a company (Phase 6.4)', () => {
  it('the owner chooses Manager or Sales; a manager adds only Sales and changes no manager', async () => {
    answers['/builder/team'] = { items: [person({ role: 'MANAGER', name: 'Meera Joshi', id: 'p2', change: false, me: true }), person({ state: 'LATE' })], total: 2, nextCursor: null };
    await show(<TeamScreen />);
    await click('Add person');
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Send invite' }).disabled).toBe(true);
    cleanup();
    await show(<TeamScreen />, { role: 'MANAGER', company: 'Shanti' });
    await click('Add person');
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Raju Patel' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'raju@gmail.com' } });
    await click('Send invite');
    expect(sent).toEqual([['/builder/team', { name: 'Raju Patel', email: 'raju@gmail.com', role: 'SALES' }]]);
    // His own line: nothing to do with it. Of Sales: a new link or take the invite back, never the role.
    await click('View: Meera Joshi');
    expect(screen.queryByRole('button', { name: 'Remove from team' })).toBeNull();
    await click('Close');
    await click('View: Kiran Vyas');
    expect(screen.queryByRole('button', { name: 'Change role' })).toBeNull();
    await click('Send invite again');
    expect(sent.at(-1)?.[0]).toBe('/builder/team/p1/again');
  });

  it('Home: the owner has company, projects and team; a manager not the company; Sales only the projects', async () => {
    // The dashboard above it has its own test (company-board.spec.tsx).
    const names = () => within(screen.getByRole('region', { name: /^(All pages|Projects of Shanti)$/ })).getAllByRole('link').map((l) => l.getAttribute('href'));
    await show(<BuilderHome />);
    expect(names()).toEqual(['/app/projects/add', '/app/company', '/app/projects', '/app/enquiries', '/app/visits', '/app/agreements', '/app/brokers', '/app/team', '/app/reports', '/app/plan']);
    cleanup();
    await show(<BuilderHome />, { role: 'MANAGER', company: 'Shanti' });
    expect(names()).toEqual(['/app/projects/add', '/app/projects', '/app/enquiries', '/app/visits', '/app/team', '/app/reports']);
    cleanup();
    await show(<BuilderHome />, { role: 'SALES', company: 'Shanti' });
    expect(names()).toEqual(['/app/projects', '/app/projects', '/app/enquiries', '/app/visits']);
    expect(screen.getByText('Projects of Shanti')).toBeTruthy();
  });

  it('out of the team: says it; an open invite is answered right there', async () => {
    answers['/builder/team/offers'] = [];
    await show(<OutOfTeam />);
    expect(screen.getByText('You are in no team now')).toBeTruthy();
    cleanup();
    answers['/builder/team/offers'] = [{ id: 'o1', company: 'Shanti', role: 'SALES' }];
    await show(<OutOfTeam />);
    await click('Join the team');
    expect(sent).toEqual([['/builder/team/offers/o1/join', {}]]);
  });

  it('test accounts say who they are', () => {
    expect(['Test Builder 1', 'Test Builder 1 Manager', 'Test Builder 1 Sales 2', 'Test Team Lead'].map((n, i) => testName(en, i === 3 ? 'STAFF' : 'BUILDER', n))).toEqual(['Builder 1', 'Builder 1: Manager', 'Builder 1: Sales 2', 'Staff: Team Lead']);
  });
});
