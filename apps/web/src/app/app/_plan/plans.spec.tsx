import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../../lib/api';
import { renderWithPrefs } from '../../../test-utils';
import { type Member, MemberProvider } from '../member-context';
import { PlanEdit } from '../_admin/PlanEdit';
import { MyPlan } from '../_help/MyPlan';
import { nextFirst } from './plan-types';
import { WaitsCard } from './WaitsCard';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/app' }));
vi.mock('../../../lib/api', async (actual) => ({ ...(await actual<object>()), api: vi.fn() }));
const mocked = vi.mocked(api);
const name = (text: string) => ({ en: text, hi: text, gu: text });
const basic = { role: 'BROKER', tier: 'BASIC', name: name('Basic'), price: 499, days: 30, on: true, limits: { properties: 25, leads: 100, photos: 15, videoMinutes: 4 } };
let mine: object;
let sent: { path: string; body: unknown }[];

beforeEach(() => {
  sent = [];
  mocked.mockImplementation(async (path, init) => {
    if (init?.method === 'POST') sent.push({ path, body: init.body });
    if (path === '/my-plan') return { ok: true, data: mine } as never;
    return { ok: true, data: { plans: { BROKER: { BASIC: basic } }, defaults: { BROKER: { BASIC: { ...basic, price: 399 } } } } } as never;
  });
});
afterEach(cleanup);
const show = async (page: ReactElement, member: object = { role: 'SUPER_ADMIN', status: 'ACTIVE' }) => {
  renderWithPrefs(<MemberProvider value={member as Member}>{page}</MemberProvider>);
  await act(async () => {});
};

describe('plans (Phase 11.1)', () => {
  it('a plan is changed: no limit, a wrong number is not saved, what changes is said before', async () => {
    await show(<PlanEdit role="BROKER" tier="BASIC" />);
    const save = screen.getByRole<HTMLButtonElement>('button', { name: 'Save plan' });
    expect(save.disabled).toBe(true);
    const price = screen.getByLabelText<HTMLInputElement>(/^Price/);
    fireEvent.change(price, { target: { value: '0' } });
    fireEvent.blur(price);
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(save.disabled).toBe(true);
    fireEvent.change(price, { target: { value: '5x49' } });
    expect(price.value).toBe('549');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Properties at a time: No limit' }));
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    expect(within(screen.getByRole('dialog')).getByText(/₹499 → ₹549.*25 → No limit/)).toBeTruthy();
  });

  it('a member sees his plan, how much is used, and how many customers wait', async () => {
    mine = { plan: { tier: 'BASIC', name: name('Basic'), provisional: false, from: '2027-01-01T00:00:00Z', until: '2027-01-31T00:00:00Z' }, free: null, numbers: [{ what: 'properties', most: 25, used: 24 }, { what: 'leads', most: null, used: 7 }], waiting: 2 };
    await show(<MyPlan />, { role: 'BROKER', status: 'ACTIVE' });
    expect(screen.getByText('24 of 25')).toBeTruthy();
    expect(screen.getByText('No limit')).toBeTruthy();
    expect(screen.getByText(/31\/01\/2027/)).toBeTruthy();
    expect(screen.getByRole('note').textContent).toContain('2');
  });

  it('a customer over the number: no name, when he opens, and the way to the plan only for the owner', async () => {
    expect(nextFirst('2026-12-31')).toBe('01/01/2027');
    expect(nextFirst('2027-01-31')).toBe('01/02/2027');
    await show(<WaitsCard at="2026-12-30T10:00:00Z" />, { role: 'BROKER', status: 'ACTIVE' });
    expect(screen.getByRole('link', { name: 'See my plan' }).getAttribute('href')).toBe('/app/plan');
    cleanup();
    await show(<WaitsCard at="2026-12-30T10:00:00Z" />, { role: 'BUILDER', status: 'ACTIVE', team: { role: 'SALES' } });
    expect(screen.queryByRole('link')).toBeNull();
  });
});
