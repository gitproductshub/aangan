import { act, cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../../i18n/messages';
import { api } from '../../../lib/api';
import { renderWithPrefs } from '../../../test-utils';
import { type Member, MemberProvider } from '../member-context';
import { OverScreen } from './OverScreen';
import type { PayNow } from './pay-types';
import { PlanNow } from './PlanNow';
import { PlanShop } from './PlanShop';
import type { MyPlanView, PlanChoice } from './plan-types';

vi.mock('../../../lib/api', async (actual) => ({ ...(await actual<object>()), api: vi.fn() }));
const name = (text: string) => ({ en: text, hi: text, gu: text });
const plan = (tier: PlanChoice['tier'], price: number, starts: string | null = null): PlanChoice => ({ tier, name: name(tier), price, days: 30, limits: { properties: 25 }, features: ['customers'], starts });
const NONE: MyPlanView = { plan: null, next: null, last: null, free: null, numbers: [], features: null, waiting: 0 };
let view: MyPlanView;
let choices: PlanChoice[];
let now: PayNow;

beforeEach(() => {
  view = NONE;
  now = { open: true, waiting: null };
  choices = [plan('BASIC', 499), plan('NORMAL', 599), plan('PREMIUM', 699)];
  vi.mocked(api).mockImplementation(async (path) => {
    const data = ({ '/my-plan': view, '/my-plan/choices': choices, '/my-bills/now': now, '/my-bills?limit=20': { items: [], total: 0, nextCursor: null } } as Record<string, unknown>)[path] ?? { phone: '+910000000000', whatsapp: null };
    return { ok: true, data } as never;
  });
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('1200'), media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const over = async () => {
  renderWithPrefs(
    <MemberProvider value={{ role: 'BROKER', status: 'DEMO_EXPIRED' } as Member}>
      <OverScreen />
    </MemberProvider>,
  );
  await act(async () => {});
};

describe('demo or plan over (V5-22; Phase 11.8)', () => {
  it('opens the plans at once, with help, agreements, account and log out', async () => {
    await over();
    expect(screen.getByRole('heading', { level: 1, name: 'Your demo has ended' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Choose plan: NORMAL' })).toBeTruthy();
    expect(screen.getAllByRole('link').map((a) => a.getAttribute('href')).filter((to) => to?.startsWith('/app'))).toEqual(['/app/agreements', '/app/account', '/app/help']);
    expect(screen.getByRole('link', { name: 'Call' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Log out' })).toBeTruthy();
  });

  it('says it when it was a plan; a payment that is looked at shows, and no second one can be started', async () => {
    view = { ...NONE, last: { name: name('Basic'), until: '2026-12-31T06:00:00Z' } };
    now = { open: true, waiting: { id: 'one', name: name('Basic'), days: 30, until: null } as never };
    await over();
    expect(screen.getByRole('heading', { level: 1, name: 'Your plan is over' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open' }).getAttribute('href')).toBe('/app/plan/one');
    expect(screen.queryByRole('button', { name: /plan:|Upgrade:/ })).toBeNull();
  });

  it('with a plan: his own is renewed, a higher one starts at once, a smaller one after it', async () => {
    const mine: MyPlanView = { ...NONE, plan: { tier: 'NORMAL', name: name('NORMAL'), provisional: false, from: '2026-12-10T06:00:00Z', until: '2027-01-09T06:00:00Z' } };
    choices = [plan('BASIC', 499, '2027-01-09T06:00:00Z'), plan('NORMAL', 599, '2027-01-09T06:00:00Z'), plan('PREMIUM', 699)];
    renderWithPrefs(<PlanShop role="BROKER" view={mine} now={now} />);
    await act(async () => {});
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Choose plan: BASIC', 'Renew plan: NORMAL', 'Upgrade: PREMIUM']);
    expect(screen.getAllByText('Starts on 09/01/2027, after your plan.')).toHaveLength(2);
    expect(screen.getByText('Starts at once. What is left of NORMAL comes after it.')).toBeTruthy();
  });

  it('"Your plan now": what comes after it; a customer whose plan is over has the free one again', () => {
    const { unmount } = renderWithPrefs(<PlanNow role="BROKER" view={{ ...NONE, plan: { tier: 'BASIC', name: name('Basic'), provisional: false, from: '2026-12-10T06:00:00Z', until: '2027-01-09T06:00:00Z' }, next: { tier: 'NORMAL', name: name('Normal'), from: '2027-01-09T06:00:00Z', until: '2027-02-08T06:00:00Z' } }} />);
    expect(screen.getByText('After that: Normal, until 08/02/2027')).toBeTruthy();
    unmount();
    renderWithPrefs(<PlanNow role="CUSTOMER" view={{ ...NONE, free: name('Free'), last: { name: name('Normal'), until: '2026-12-31T06:00:00Z' } }} />);
    const card = within(screen.getByRole('region', { name: 'Your plan now' }));
    expect(card.getByText('Free')).toBeTruthy();
    expect(card.getByText('Normal was over on 31/12/2026. Now you have the free plan.')).toBeTruthy();
  });

  it('the words of the last days are short in every language: they stand in the thin strip of a phone', () => {
    for (const { panel } of Object.values(MESSAGES)) for (const text of [panel.planLeft, panel.planLeftOne]) expect(text.length, text).toBeLessThan(30);
  });
});
