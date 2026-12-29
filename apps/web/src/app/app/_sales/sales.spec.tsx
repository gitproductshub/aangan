import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../../lib/api';
import { renderWithPrefs, replace } from '../../../test-utils';
import { ShareProject } from '../_agreement/ShareProject';
import { ProjectBrokers } from '../_agreement/WithBroker';
import { type Member, MemberProvider } from '../member-context';
import { NetworkProjectOne } from '../_network/NetworkProjectOne';
import { NetworkProjects } from '../_network/NetworkProjects';
import { FIRST } from '../_admin/useList';
import { BrokersScreen } from './BrokersScreen';
import { DealsCard } from './DealsCard';
import { SellerCustomers } from './SellerCustomers';
import type { CompanyBroker, CompanyDeal, NetworkProject } from './sales-types';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
const mocked = vi.mocked(api);
const at = '2026-12-20T06:00:00.000Z';
const names = (en: string) => ({ en, hi: null, gu: null });
const project = { id: 'p1', name: 'Shanti Heights', type: null, kinds: ['FLAT' as const], stage: 'BUILDING' as const, readyBy: '2028-06', city: names('Junagadh'), area: names('Zanzarda Road'), cover: null, from: 3_850_000 };
const terms = { feeKind: 'PERCENT', fee: 2, days: 90, exclusive: false, words: null } as const;
const offered: NetworkProject = { id: 'o1', project, from: 'Shanti Developers', terms, units: null, since: at, agreement: null };
const deal: CompanyDeal = { id: 'd1', unit: 'A-101', price: 4_000_000, feeKind: 'PERCENT', fee: 2, amount: 80_000, soldAt: at, undoneAt: null, paidAt: null, gotAt: null, broker: 'Bharat Properties', project: { id: 'p1', name: 'Shanti Heights' }, agreementId: 'a1' };
const broker: CompanyBroker = { id: 'a1', name: 'Bharat Properties', active: true, projects: 2, registered: 3, given: 2, deals: 1, amount: 80_000, open: 80_000 };
const page = (items: unknown[]) => ({ items, total: items.length, nextCursor: null });
let answers: Record<string, unknown>;
let sent: { path: string; body: unknown }[];
let refuse: string | null;
const settle = async () => {
  for (let i = 0; i < 5; i++) await act(async () => new Promise((done) => setTimeout(done)));
};
const show = async (ui: React.ReactElement, member: Partial<Member> = {}, wide = false) => {
  window.matchMedia = ((query: string) => ({ matches: wide && query.includes('1200'), media: query, addEventListener: () => {}, removeEventListener: () => {} })) as never;
  renderWithPrefs(<MemberProvider value={{ id: 'm1', fullName: 'Hitesh Shah', email: 'h@example.com', role: 'BUILDER', status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20, ...member }}>{ui}</MemberProvider>, { locale: 'en' });
  await settle();
};
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
const tap = async (el: HTMLElement) => {
  fireEvent.click(el);
  await settle();
};
const text = () => document.body.textContent ?? '';

beforeEach(() => {
  answers = {};
  sent = [];
  refuse = null;
  mocked.mockImplementation(async (path, init) => {
    if (init?.method === 'POST') {
      sent.push({ path, body: init.body });
      return (refuse ? { ok: false, status: 409, error: { code: refuse } } : { ok: true, data: answers[`POST ${path}`] ?? { id: 'a9' } }) as never;
    }
    const found = answers[path] ?? answers[path.split('?')[0] ?? ''];
    return (found ? { ok: true, data: found } : { ok: false, status: 404, error: { code: 'X' } }) as never;
  });
});
afterEach(cleanup);

describe('a project for all brokers (V4-2; Phase 6.7)', () => {
  it('the builder: the door on the page of the project, the terms once, and out again; not in the demo', async () => {
    answers['/builder/projects/p1/brokers'] = { items: [], offer: null };
    await show(<ProjectBrokers id="p1" live />);
    expect(screen.getByRole('link', { name: 'Offer to all brokers' }).getAttribute('href')).toBe('/app/projects/p1/open');
    cleanup();
    await show(<ProjectBrokers id="p1" live />, { status: 'DEMO' });
    expect(text()).toContain('With a plan you can offer it to all brokers');
    expect(screen.queryByRole('link', { name: 'Offer to all brokers' })).toBeNull();
    cleanup();
    answers['/builder/projects/p1/brokers'] = { items: [{ id: 'a1', name: 'Bharat Properties', state: 'PENDING', until: at, asks: true }], offer: { id: 'o1', terms, units: null, since: at } };
    await show(<ProjectBrokers id="p1" live />);
    expect(text()).toContain('In the Broker Network since 20/12/2026');
    expect(text()).toContain('2% of the price  ·  90 days');
    expect(text()).toContain('Your answer');
    await tap(button('Take it out'));
    await tap(within(screen.getByRole('dialog')).getByRole('button', { name: 'Take it out' }));
    expect(sent).toEqual([{ path: '/builder/projects/p1/open/out', body: {} }]);
    cleanup();
    // Not live and not offered: nothing to do there.
    answers['/builder/projects/p1/brokers'] = { items: [], offer: null };
    await show(<ProjectBrokers id="p1" live={false} />);
    expect(text()).toBe('');
  });

  it('the terms are set once for everybody, for the whole project', async () => {
    answers['/builder/projects/p1/to-share'] = { project, units: [] };
    answers['/agreements/line'] = { en: 'Aangan only keeps the record.', hi: '', gu: '' };
    await show(<ShareProject id="p1" all />);
    await tap(screen.getByRole('radio', { name: /Whole project/ }));
    await tap(button('Set the terms'));
    expect(text()).toContain('These terms are the same for everybody');
    expect(button('See it once more').disabled).toBe(true);
    await tap(button('2%'));
    await tap(button('See it once more'));
    const card = within(screen.getByRole('dialog', { name: 'Offer it to all brokers?' }));
    for (const box of card.getAllByRole('checkbox')) await tap(box);
    await tap(card.getByRole('button', { name: 'Offer to all brokers' }));
    expect(sent[0]).toMatchObject({ path: '/builder/projects/p1/open', body: { unitIds: null, terms: { feeKind: 'PERCENT', fee: 2 } } });
    expect(replace).toHaveBeenCalledWith('/app/projects/p1');
  });

  it('a broker finds it with company and commission, asks for it once; a demo only how many there are', async () => {
    answers['/network/projects'] = page([offered, { ...offered, id: 'o2', project: { ...project, id: 'p2', name: 'Girnar Square' }, units: 3, agreement: { id: 'a7', active: false } }]);
    await show(<NetworkProjects demo={false} place={FIRST} onPlace={() => {}} />, { role: 'BROKER' });
    expect(screen.getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual(['/app/network/projects/p1', '/app/agreements/a7']);
    expect(text()).toContain('Shanti Developers2% of the price  ·  Whole project');
    expect(text()).toContain('You asked');
    cleanup();
    answers['/network/projects/glimpse'] = { total: 7, items: [project] };
    await show(<NetworkProjects demo place={FIRST} onPlace={() => {}} />, { role: 'BROKER', status: 'DEMO' });
    expect(text()).toContain('7 projects for all brokers');
    expect(screen.queryByRole('link')).toBeNull();
    expect(text()).not.toContain('Shanti Developers');
  });

  it('of a developer (Phase 8.5): he is called so, and plots are plots', async () => {
    const plotting = { ...project, type: 'PLOTTING' as const, kinds: ['PLOT' as const] };
    answers['/network/projects/p1'] = { ...offered, units: 3, page: { ...plotting, about: null, address: null, amenities: [], files: [], units: { free: 4, total: 6, types: [] }, plots: [], progress: null, plan: [] } };
    await show(<NetworkProjectOne id="p1" />, { role: 'BROKER' });
    expect(text()).toContain('Developer: Shanti Developers');
    expect(text()).toContain('3 plots');
    expect(text()).not.toMatch(/builder/i);
  });

  it('interested: the fixed terms once more, both boxes; changed meanwhile says so', async () => {
    answers['/network/projects/p1'] = { ...offered, page: { ...project, about: null, address: null, amenities: [], files: [], units: { free: 4, total: 6, types: [] }, plots: [], progress: null, plan: [] } };
    answers['/agreements/line'] = { en: 'Aangan only keeps the record.', hi: '', gu: '' };
    await show(<NetworkProjectOne id="p1" />, { role: 'BROKER' });
    expect(text()).toContain('Builder: Shanti Developers');
    await tap(button('I am interested'));
    const card = within(screen.getByRole('dialog'));
    for (const box of card.getAllByRole('checkbox')) await tap(box);
    refuse = 'OFFER_CHANGED';
    await tap(card.getByRole('button', { name: 'Yes, I am interested' }));
    expect(text()).toContain('It changed just now. Look again.');
    refuse = null;
    await tap(card.getByRole('button', { name: 'Yes, I am interested' }));
    expect(sent.at(-1)).toMatchObject({ path: '/network/projects/p1/interested', body: { offerId: 'o1' } });
    expect(replace).toHaveBeenCalledWith('/app/agreements/a9');
  });
});

describe('customers of a broker and the commission (V3-8, V3-9; Phase 6.7)', () => {
  it('the builder has name and number only when the broker gives them; then the broker reads how it goes on', async () => {
    answers['/agreements/a1/customers'] = page([
      { id: 'c1', customer: { id: 'b1', name: 'Zaver Malaviya' }, at, givenAt: null, now: null },
      { id: 'c2', customer: { id: 'b2', name: 'Ramesh Patel' }, at, givenAt: at, now: { status: 'CONTACTED', visit: { at: '2027-01-12T05:30:00.000Z', state: 'AGREED' }, units: [{ name: 'A-101', status: 'BOOKED' }] } },
    ]);
    await show(<SellerCustomers id="a1" company="Shanti Developers" active />, { role: 'BROKER' });
    expect(text()).toContain('Only you see them');
    expect(text()).toContain('Given on 20/12/2026');
    expect(text()).toContain('Visit 12/01/2027, 11:00\u00a0AM');
    expect(text()).toContain('A-101: Booked');
    await tap(button('Give to builder: Zaver Malaviya'));
    const card = within(screen.getByRole('dialog', { name: 'Give Zaver Malaviya to the builder?' }));
    refuse = 'CLAIM_CHANGED';
    await tap(card.getByRole('button', { name: 'Give to builder' }));
    expect(text()).toContain('The number changed. Register again.');
    refuse = null;
    await tap(card.getByRole('button', { name: 'Give to builder' }));
    expect(sent.at(-1)).toEqual({ path: '/agreements/a1/customers/c1/give', body: {} });
    cleanup();
    // Over: what was, nothing to do.
    await show(<SellerCustomers id="a1" company="Shanti Developers" active={false} />, { role: 'BROKER' });
    expect(screen.queryByRole('button', { name: /Give|Register/ })).toBeNull();
  });

  it('a customer whom the builder knows already can not be registered', async () => {
    answers['/agreements/a1/customers'] = page([]);
    answers['/broker/customers'] = { items: [{ id: 'b1', name: 'Zaver Malaviya', phone: '9876501234', purpose: 'SELL', type: null, areaText: null, bhk: 3, max: null }] };
    answers['POST /agreements/a1/customers'] = { state: 'THEIRS', by: null, at: null };
    await show(<SellerCustomers id="a1" company="Shanti Developers" active />, { role: 'BROKER' });
    await tap(button('Register a customer'));
    await tap(screen.getByRole('radio', { name: /Zaver Malaviya/ }));
    await tap(button('Register'));
    expect(sent).toEqual([{ path: '/agreements/a1/customers', body: { customerId: 'b1' } }]);
    expect(screen.getByRole('dialog', { name: 'The builder knows this customer' })).toBeTruthy();
  });

  it('each side writes down the commission once; a unit that is free again asks for nothing', async () => {
    answers['/agreements/a1/deals'] = page([deal, { ...deal, id: 'd2', unit: 'A-102', undoneAt: at }, { ...deal, id: 'd3', unit: 'A-103', paidAt: at, gotAt: at }, { ...deal, id: 'd4', unit: 'A-104', amount: null, price: null, gotAt: at }]);
    await show(<DealsCard id="a1" mine={false} other="Shanti Developers" active />, { role: 'BROKER' });
    expect(text()).toContain('₹80,000To pay');
    expect(text()).toContain('The unit is free again since 20/12/2026. Nothing is to pay.');
    expect(text()).toContain('Settled');
    expect(text()).toContain('Price not written');
    expect(screen.getAllByRole('button', { name: 'Commission came' })).toHaveLength(1);
    await tap(button('Commission came'));
    await tap(within(screen.getByRole('dialog')).getByRole('button', { name: 'Commission came' }));
    expect(sent).toEqual([{ path: '/agreements/a1/deals/d1/got', body: {} }]);
  });

  it('the owner of the company: the sums, each broker, the commission record and "paid"', async () => {
    answers['/builder/brokers'] = { ...page([broker, { ...broker, id: 'a2', name: 'Hiren Joshi', active: false, projects: 1, deals: 0, amount: 0, open: 0 }]), sums: { brokers: 2, given: 4, deals: 1, open: 80_000 } };
    answers['/builder/deals'] = page([deal]);
    await show(<BrokersScreen />);
    expect(text()).toContain('Customers given: 2  ·  Units sold: 1');
    expect(screen.getByRole('link', { name: 'View: Hiren Joshi' }).getAttribute('href')).toBe('/app/agreements/a2');
    await tap(button(/Still to pay/));
    expect(mocked.mock.calls.some(([path]) => path.startsWith('/builder/deals?state=open'))).toBe(true);
    await tap(button('View: Shanti Heights A-101'));
    const card = within(screen.getByRole('dialog', { name: 'Shanti Heights A-101' }));
    expect(card.getByText('₹80,000')).toBeTruthy();
    expect(card.getByRole('link', { name: 'Open agreement' }).getAttribute('href')).toBe('/app/agreements/a1');
    await tap(card.getByRole('button', { name: 'I have paid' }));
    await tap(within(screen.getByRole('dialog', { name: 'Is the commission paid?' })).getByRole('button', { name: 'I have paid' }));
    expect(sent).toEqual([{ path: '/builder/deals/d1/paid', body: {} }]);
    cleanup();
    await show(<BrokersScreen />, {}, true);
    expect(screen.getByRole('table')).toBeTruthy();
    await tap(button('Brokers'));
    expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Broker', 'Registered', 'Given to you', 'Units sold', 'Commission', 'Still to pay', 'Status', 'View']);
  });
});
