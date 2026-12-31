import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../../lib/api';
import { location, renderWithPrefs } from '../../../test-utils';
import { type Member, MemberProvider } from '../member-context';
import { PlanEdit } from '../_admin/PlanEdit';
import { FeatureOff } from '../FeatureOff';
import { MyPlan } from '../_help/MyPlan';
import { nextFirst } from './plan-types';
import { WaitsCard } from './WaitsCard';

vi.mock('../../../lib/api', async (actual) => ({ ...(await actual<object>()), api: vi.fn() }));
const mocked = vi.mocked(api);
const name = (text: string) => ({ en: text, hi: text, gu: text });
const basic = { role: 'BROKER', tier: 'BASIC', name: name('Basic'), price: 499, days: 30, on: true, features: ['customers', 'diary'], limits: { properties: 25, leads: 100, photos: 15, videoMinutes: 4 } };
let mine: object;
let sent: { path: string; body: unknown }[];

beforeEach(() => {
  location.pathname = '/app';
  sent = [];
  mocked.mockImplementation(async (path, init) => {
    if (init?.method === 'POST') sent.push({ path, body: init.body });
    if (path === '/my-plan/choices') return { ok: true, data: [basic, { ...basic, tier: 'PREMIUM', name: name('Premium'), features: ['customers', 'diary', 'deals', 'network', 'reports'] }] } as never;
    if (path === '/my-plan') return { ok: true, data: mine } as never;
    if (path.startsWith('/my-bills?')) return { ok: true, data: { items: [], total: 0, nextCursor: null } } as never;
    return { ok: true, data: { plans: { BROKER: { BASIC: basic } }, defaults: { BROKER: { BASIC: { ...basic, price: 399 } } } } } as never;
  });
});
afterEach(cleanup);
const show = async (screen: ReactElement, member: object = { role: 'SUPER_ADMIN', status: 'ACTIVE' }) => {
  renderWithPrefs(<MemberProvider value={member as Member}>{screen}</MemberProvider>);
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

  it('what a plan has is ticked; taken out it is said before saving (Phase 11.2)', async () => {
    await show(<PlanEdit role="BROKER" tier="BASIC" />);
    const tick = (what: RegExp) => screen.getByRole('checkbox', { name: what });
    expect(screen.getAllByRole('checkbox').filter((box) => box.getAttribute('aria-checked') === 'true')).toHaveLength(2);
    fireEvent.click(tick(/^Diary/));
    fireEvent.click(tick(/^Reports/));
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }));
    expect(within(screen.getByRole('dialog')).getByText(/Diary: In it → Not in it\. Reports: Not in it → In it/)).toBeTruthy();
  });

  it('a page that his plan does not have says in which plan it is; the team of a company has no way to buy', async () => {
    mine = { plan: { tier: 'BASIC', name: name('Basic'), provisional: false, from: '2027-01-01T00:00:00Z', until: '2027-01-31T00:00:00Z' }, free: null, numbers: [], waiting: 0, features: ['customers', 'diary'] };
    location.pathname = '/app/reports';
    await show(<FeatureOff look="LOCK" />, { role: 'BROKER', status: 'ACTIVE' });
    expect(await screen.findByText('This is in the plan: Premium.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'See plans' }).getAttribute('href')).toBe('/app/plan');
    cleanup();
    await show(<FeatureOff look="LOCK" />, { role: 'BUILDER', status: 'ACTIVE', team: { role: 'SALES' } });
    expect(await screen.findByText(/Its owner can choose another one/)).toBeTruthy();
    expect(screen.getByRole('link').getAttribute('href')).toBe('/app');
    // Locked by a switch of Super Admin, not by the plan.
    cleanup();
    mine = { ...mine, features: null };
    await show(<FeatureOff look="LOCK" />, { role: 'BROKER', status: 'ACTIVE' });
    expect(screen.getByText('This opens with a plan.')).toBeTruthy();
    // On his plan page: a tick at what he has, the plan beside the rest.
    cleanup();
    mine = { ...mine, features: ['customers', 'diary'] };
    await show(<MyPlan />, { role: 'BROKER', status: 'ACTIVE' });
    expect(screen.getAllByText('In Premium')).toHaveLength(3);
  });
});
