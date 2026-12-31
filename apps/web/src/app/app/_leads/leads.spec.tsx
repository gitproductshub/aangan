import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../../lib/api';
import { indiaTime, todayDay } from '../../../lib/date';
import { renderWithPrefs } from '../../../test-utils';
import { type Member, MemberProvider } from '../member-context';
import type { LeadFull } from './lead-types';
import { LeadForm } from './LeadForm';
import { LeadPage } from './LeadPage';
import { LeadsScreen } from './LeadsScreen';
import { VisitsScreen } from './VisitsScreen';

vi.mock('../../../lib/api', async (original) => ({ ...(await original<object>()), api: vi.fn() }));
const go = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: go, replace: go }), usePathname: () => '/app/enquiries' }));
const mocked = vi.mocked(api);
const project = { id: 'p1', name: 'Shanti Heights' };
const soon = new Date(Date.now() + 3_600_000).toISOString();
const lead: LeadFull = { id: 'l1', name: 'Meera Joshi', project, to: null, source: 'ASKED', broker: null, status: 'NEW', fresh: false, waits: false, at: new Date().toISOString(), visit: null, phone: '+919876543210', note: null, units: [] };
let answers: Record<string, unknown>;
let sent: [string, unknown][];
let refuse: string | null;
let n = 0;
const show = async (ui: React.ReactElement, team?: Member['team']) => {
  const member = { id: `b${++n}`, fullName: 'Hitesh Shah', email: 'h@example.com', role: 'BUILDER', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20, ...(team && { team }) } as Member;
  renderWithPrefs(<MemberProvider value={member}>{ui}</MemberProvider>, { locale: 'en' });
  await act(async () => {});
};
const click = async (name: string | RegExp, role = 'button') => {
  fireEvent.click(screen.getAllByRole(role, { name })[0] as HTMLElement);
  // A card loads its list after a timer of its own.
  for (let i = 0; i < 3; i++) await act(async () => new Promise((done) => setTimeout(done)));
};
const SALES = { role: 'SALES', company: 'Shanti' } as const;

beforeEach(() => {
  sent = [];
  refuse = null;
  answers = {
    '/builder/leads': { items: [lead], total: 1, nextCursor: null },
    '/builder/leads/numbers': { counts: { NEW: 1, CONTACTED: 0, CLOSED: 0 }, total: 1, notGiven: 1, waiting: 1 },
    '/builder/leads/people': [{ id: 'o', name: 'Hitesh Shah', role: 'OWNER', open: 0 }, { id: 's', name: 'Kiran Vyas', role: 'SALES', open: 2 }],
    '/builder/leads/l1': lead,
    '/builder/projects': { items: [project], total: 1 },
    '/builder/projects/p1/units': { items: [{ id: 'u1', name: 'A-101', kind: 'FLAT', bhk: 2, price: 3_850_000 }], total: 1 },
    '/builder/visits': [{ id: 'v1', at: soon, state: 'AGREED', mine: true, lead: { id: 'l1', name: 'Meera Joshi' }, project: 'Shanti Heights', to: 'Kiran Vyas' }],
  };
  mocked.mockImplementation(async (path, init) => {
    if (init?.method === 'POST') {
      sent.push([path, init.body]);
      return (refuse ? { ok: false, status: 409, error: { code: refuse } } : { ok: true, data: { id: 'l9' } }) as never;
    }
    return { ok: true, data: answers[path.split('?')[0] ?? ''] } as never;
  });
});
afterEach(cleanup);

describe('Customers of a company (P2 "Lead aur sales"; Phase 6.5)', () => {
  it('the list: who has nobody yet; Sales sees no "Not given yet" and nobody of the team', async () => {
    await show(<LeadsScreen />);
    expect(screen.getByText('Meera Joshi')).toBeTruthy();
    expect(screen.getAllByText(/Not given yet/).length).toBeGreaterThan(1);
    expect(screen.getByRole('link', { name: /Meera Joshi/ }).getAttribute('href')).toBe('/app/enquiries/l1');
    cleanup();
    await show(<LeadsScreen />, SALES);
    expect(screen.queryByText(/Not given yet/)).toBeNull();
    expect(mocked.mock.calls.filter(([path]) => path === '/builder/leads/people')).toHaveLength(1);
  });

  it('given to somebody of the team; "Nobody" is only there when somebody has them', async () => {
    await show(<LeadPage id="l1" />);
    await click('Give');
    expect(screen.queryByRole('radio', { name: /^Nobody/ })).toBeNull();
    await click(/Kiran Vyas/, 'radio');
    fireEvent.click(screen.getAllByRole('button', { name: 'Give' }).at(-1) as HTMLElement);
    await act(async () => {});
    expect(sent).toEqual([['/builder/leads/l1/give', { to: 's' }]]);
  });

  it('a unit for them; taken by somebody else meanwhile = one plain line, choose again; Sales books nothing', async () => {
    refuse = 'UNIT_CHANGED';
    await show(<LeadPage id="l1" />);
    await click('Book a unit');
    await click(/A-101/, 'radio');
    await click('Yes, book it');
    expect(sent).toEqual([['/builder/leads/l1/unit', { unitId: 'u1' }]]);
    expect(screen.getByRole('alert')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Yes, book it' }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    await show(<LeadPage id="l1" />, SALES);
    expect(screen.queryByRole('button', { name: 'Book a unit' })).toBeNull();
    expect(screen.queryByText('Looked after by')).toBeNull();
  });

  it('somebody from the office: the visit is written down as agreed, nobody is asked', async () => {
    answers['/builder/leads/l1'] = { ...lead, source: 'OWN' };
    await show(<LeadPage id="l1" />);
    expect(screen.getByText(/Written down on/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Write down a visit' })).toBeTruthy();
  });

  it('writing one down: name and number are needed, the only project is chosen already', async () => {
    await show(<LeadForm />);
    const save = screen.getByRole('button', { name: 'Save customer' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Dinesh Raval' } });
    fireEvent.change(screen.getByLabelText('Mobile number'), { target: { value: '9876543210' } });
    refuse = 'LEAD_THERE';
    await click('Save customer');
    expect(sent).toEqual([['/builder/leads', { projectId: 'p1', name: 'Dinesh Raval', phone: '9876543210', to: null }]]);
    expect(screen.getByRole('alert').textContent).toBe('This number is already in this project.');
  });

  it('the calendar: the day of a visit says how many; a tap on the day shows who comes, with whom', async () => {
    await show(<VisitsScreen />);
    const day = indiaTime(soon).day;
    if (day.slice(0, 7) !== todayDay().slice(0, 7)) await click('Next month');
    await click(/Visits: 1$/);
    expect(screen.getByText('With Kiran Vyas')).toBeTruthy();
    expect(screen.getAllByRole('link').some((l) => l.getAttribute('href') === '/app/enquiries/l1')).toBe(true);
  });
});
