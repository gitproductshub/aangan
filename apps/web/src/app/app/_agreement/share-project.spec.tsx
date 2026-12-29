import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../../lib/api';
import { renderWithPrefs, replace } from '../../../test-utils';
import { RecordScreen } from '../_admin/RecordScreen';
import { type Member, MemberProvider } from '../member-context';
import { AgreementPage } from './AgreementPage';
import type { AgreementFull } from './agreement-types';
import { GivenScreen } from './GivenScreen';
import { ShareProject } from './ShareProject';
import { ProjectBrokers } from './WithBroker';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
const mocked = vi.mocked(api);
const iso = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
const names = (en: string) => ({ en, hi: null, gu: null });
const place = { city: names('Junagadh'), area: names('Zanzarda Road') };
const project = { id: 'p1', name: 'Shanti Heights', kinds: ['FLAT' as const], stage: 'BUILDING' as const, readyBy: '2028-06', ...place, cover: null, from: 3_850_000 };
const units = ['A-101', 'A-102', 'S-01'].map((name, i) => ({ id: `u${i}`, name, kind: i < 2 ? 'FLAT' : 'SHOP', bhk: i < 2 ? 2 : null, price: 4_000_000 - i * 100_000 }));
const terms = { feeKind: 'PERCENT', fee: 2, days: 90, exclusive: false, words: null } as const;
const asked: AgreementFull = {
  id: 'a1', number: 'AG-00031', kind: 'PROJECT', state: 'PENDING', mine: false, turn: 'ME', offered: false, other: 'Shanti Developers', me: 'Bharat Properties', terms, at: iso(-1), answerBy: iso(6), validUntil: null,
  property: { purpose: 'SELL', form: null, type: null, ...place, bhk: null, size: null, unit: null, price: 3_900_000, cover: null, project: { name: 'Shanti Heights', kinds: ['FLAT'], units: ['A-102', 'S-01'] } },
  no: 1, agreedNo: null, versions: [{ no: 1, mine: false, at: iso(-1), terms }], acts: [{ what: 'SENT', no: 1, mine: false, at: iso(-1), note: null, termsAt: iso(-1), moneyAt: iso(-1) }], acceptedAt: null, endedAt: null, line: { en: 'Aangan only keeps the record.', hi: '', gu: '' }, phone: null, open: null, lent: null, listingId: null, customer: null, project: null, projectId: null, shop: null,
};
const page = (items: unknown[]) => ({ items, total: items.length, page: 1, limit: 20, before: null, after: null });
let answers: Record<string, unknown>;
let sent: { path: string; body: Record<string, unknown> }[];
let refuse: string | null;
const show = async (ui: React.ReactElement, role: Member['role'] = 'BUILDER') => {
  renderWithPrefs(<MemberProvider value={{ id: 'm1', fullName: 'Hitesh Shah', email: 'h@example.com', role, status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 }}>{ui}</MemberProvider>, { locale: 'en' });
  for (let i = 0; i < 4; i++) await act(async () => new Promise((done) => setTimeout(done)));
};
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
const tap = async (el: HTMLElement) => {
  fireEvent.click(el);
  for (let i = 0; i < 4; i++) await act(async () => new Promise((done) => setTimeout(done)));
};
const text = () => document.body.textContent ?? '';

beforeEach(() => {
  answers = { '/agreements/a1': asked, '/agreements/line': asked.line, '/builder/projects/p1/to-share': { project, units }, '/brokers': { items: [{ pick: 'k1', name: 'Hiren Joshi', city: 'Junagadh', office: null, years: null, photo: null, sold: 0, areas: [], verified: false, since: iso(-90), asked: false }], more: false, area: null, seed: 5 } };
  sent = [];
  refuse = null;
  mocked.mockImplementation(async (path, init) => {
    if (init?.method === 'POST') {
      sent.push({ path, body: init.body as Record<string, unknown> });
      return (refuse ? { ok: false, status: 409, error: { code: refuse } } : { ok: true, data: { id: 'a9' } }) as never;
    }
    const found = answers[path] ?? answers[path.split('?')[0] ?? ''];
    return (found ? { ok: true, data: found } : { ok: false, status: 404, error: { code: 'X' } }) as never;
  });
});
afterEach(cleanup);

describe('a project of a builder to a broker (P2, V4-2; Phase 6.6)', () => {
  it('some units, then a broker, then the commission for each unit; the refusal says what to do', async () => {
    await show(<ShareProject id="p1" />);
    expect(button('Choose a broker').disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'A-101' })).toBeNull();
    await tap(screen.getByRole('radio', { name: /Some units/ }));
    expect(text()).toContain('Tap at least one unit');
    const flats = within(screen.getByRole('region', { name: '2 BHK Flat' }));
    await tap(flats.getByRole('button', { name: 'All 2' }));
    await tap(button('A-101'));
    await tap(button('S-01'));
    await tap(button('Choose a broker'));
    expect(text()).toContain('2 units: A-102, S-01');
    expect(screen.getByLabelText('Search by name')).toBeTruthy();
    await tap(button('Choose: Hiren Joshi'));
    expect(text()).toContain('Missing: commission');
    expect(screen.queryByText('Who may sell it?')).toBeNull();
    await tap(button('2%'));
    await tap(button('See it once more'));
    expect(screen.getByRole('dialog').textContent).toContain('2% of the price');
    for (const box of screen.getAllByRole('checkbox')) await tap(box);
    refuse = 'UNIT_CHANGED';
    await tap(button('Send agreement'));
    expect(screen.getByRole('dialog').textContent).toContain('A unit is not free now.');
    refuse = null;
    await tap(button('Send agreement'));
    expect(sent.at(-1)).toMatchObject({ path: '/builder/projects/p1/brokers', body: { unitIds: ['u1', 'u2'], pick: 'k1', terms: { feeKind: 'PERCENT', fee: 2, exclusive: false } } });
    expect(replace).toHaveBeenCalledWith('/app/agreements/a9');
  });

  it('in the free trial: how many brokers there are, a few names, no search', async () => {
    answers['/brokers'] = { ...(answers['/brokers'] as object), total: 14 };
    await show(<ShareProject id="p1" />);
    await tap(screen.getByRole('radio', { name: /Whole project/ }));
    await tap(button('Choose a broker'));
    expect(text()).toContain('14 brokers work in your city. In the free trial you see 3 of them and can give your projects to 2.');
    expect(screen.queryByLabelText('Search by name')).toBeNull();
  });

  it('the broker reads which project, which units and the commission; nothing to open yet', async () => {
    await show(<AgreementPage id="a1" />, 'BROKER');
    expect(screen.getByRole('heading', { name: 'Shanti Developers gives you this project to sell' })).toBeTruthy();
    for (const words of ['Shanti Heights, Zanzarda Road, Junagadh', '2 units: A-102, S-01', 'Commission for each unit', '2% of the price', 'All details, the brochure and the number open']) expect(text()).toContain(words);
    expect(screen.queryByRole('region', { name: 'Units' })).toBeNull();
    expect(screen.queryByText('Who sells it')).toBeNull();
    // The builder can only send the way to it (V3-10).
    cleanup();
    answers['/agreements/a1'] = { ...asked, mine: true, turn: 'OTHER', projectId: 'p1' };
    await show(<AgreementPage id="a1" />);
    const link = decodeURIComponent(screen.getByRole<HTMLAnchorElement>('link', { name: 'Send on WhatsApp' }).href);
    expect(link).toContain('/app/agreements/a1');
    expect(link).not.toMatch(/Shanti|Zanzarda|A-102/);
    expect(screen.getByRole('link', { name: 'Open my project' }).getAttribute('href')).toBe('/app/projects/p1');
  });

  it('active: the units as they stand now, the page of the project, and it in "Given to me"', async () => {
    const looked = { ...project, address: 'Near the ring road', about: 'Two towers.', amenities: [], files: [], units: { total: 2, free: 1, from: 3_900_000, types: [] }, plots: [], progress: null, plan: [] };
    answers['/agreements/a1'] = { ...asked, state: 'ACTIVE', turn: null, agreedNo: 1, answerBy: null, validUntil: iso(80), phone: '+919800000001', project: looked };
    answers['/agreements/a1/units'] = page([{ id: 'u1', name: 'A-102', kind: 'FLAT', bhk: 2, area: 950, price: 3_900_000, status: 'AVAILABLE' }]);
    await show(<AgreementPage id="a1" />, 'BROKER');
    const mine = within(screen.getByRole('region', { name: 'Units' }));
    expect(mine.getByText('A-102')).toBeTruthy();
    expect(mocked.mock.calls.some(([path]) => path.startsWith('/agreements/a1/units?status=AVAILABLE'))).toBe(true);
    await tap(mine.getByRole('button', { name: 'All' }));
    expect(mocked.mock.calls.at(-1)?.[0]).not.toContain('status=');
    expect(text()).toContain('Near the ring road');
    cleanup();
    answers['/agreements/projects'] = page([{ id: 'a1', number: 'AG-00031', from: 'Shanti Developers', terms, validUntil: iso(80), units: 2, project }]);
    answers['/agreements/properties'] = page([]);
    await show(<GivenScreen />, 'BROKER');
    await tap(button('Projects'));
    expect(screen.getByRole('link', { name: /Shanti Heights/ }).getAttribute('href')).toBe('/app/agreements/a1');
    expect(text()).toContain('2% of the price');
  });

  it('on the page of the project: who has it; Super Admin: the record with its project', async () => {
    answers['/builder/projects/p1/brokers'] = { items: [{ id: 'a1', name: 'Hiren Joshi', state: 'COUNTER', until: iso(5), asks: true }] };
    await show(<ProjectBrokers id="p1" live />);
    expect(screen.getByRole('link', { name: /Hiren Joshi/ }).textContent).toContain('Your answer');
    expect(screen.getByRole('link', { name: 'Give to one more broker' }).getAttribute('href')).toBe('/app/projects/p1/brokers');
    cleanup();
    const person = (fullName: string, role: string) => ({ id: fullName, fullName, role, city: 'Junagadh', email: 'x@example.com', phone: null, closed: false });
    answers['/admin/agreements/a1'] = { ...asked, mine: true, me: 'Shanti Developers', other: 'Hiren Joshi', from: person('Shanti Developers', 'BUILDER'), to: person('Hiren Joshi', 'BROKER'), listing: null, project: { id: 'p1', there: true, deletedAt: null, address: 'Near the ring road' }, deals: [], test: false };
    await show(<RecordScreen id="a1" />, 'SUPER_ADMIN');
    expect(screen.getByRole('heading', { name: 'Shanti Developers gave a project to Hiren Joshi' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open the project' }).getAttribute('href')).toBe('/app/projects/p1');
  });

  it('of a developer (Phase 7.10): some plots, in his words; also "for all brokers" (Phase 8.5); the broker reads who gives it', async () => {
    const plotting = { ...project, name: 'Kesar Plots', kinds: ['PLOT' as const] };
    answers['/builder/projects/p1/to-share'] = { project: plotting, units: ['01', '02'].map((name, i) => ({ id: `u${i}`, name, kind: 'PLOT', bhk: null, price: 1_600_000 })) };
    answers['/brokers'] = { ...(answers['/brokers'] as object), total: 9 };
    await show(<ShareProject id="p1" />, 'DEVELOPER');
    await tap(screen.getByRole('radio', { name: /Some plots/ }));
    expect(text()).toContain('Tap at least one plot');
    await tap(button('02'));
    await tap(button('Choose a broker'));
    expect(text()).toContain('1 plot: 02');
    expect(text()).toContain('9 brokers work in your city. In the free trial you see 3 of them and can give your projects and land to 2.');
    cleanup();
    answers['/builder/projects/p1/brokers'] = { items: [], offer: null };
    await show(<ProjectBrokers id="p1" live />, 'DEVELOPER');
    expect(screen.getByRole('link', { name: 'Give to a broker' }).getAttribute('href')).toBe('/app/projects/p1/brokers');
    expect(screen.getByRole('link', { name: 'Offer to all brokers' }).getAttribute('href')).toBe('/app/projects/p1/open');
    cleanup();
    answers['/agreements/a1/customers'] = page([]);
    answers['/agreements/a1/deals'] = page([{ id: 'd1', unit: '02', price: 1_600_000, feeKind: 'PERCENT', fee: 2, amount: 32_000, soldAt: iso(-1), undoneAt: null, paidAt: null, gotAt: null }]);
    answers['/agreements/a1'] = { ...asked, state: 'ACTIVE', turn: null, agreedNo: 1, answerBy: null, validUntil: iso(80), other: 'Sorath Township', property: { ...asked.property, project: { name: 'Kesar Plots', kinds: ['PLOT'], units: ['02'], developer: true } } };
    await show(<AgreementPage id="a1" />, 'BROKER');
    for (const words of ['Developer', 'The developer sees name and number only when you give them', 'Developer: paid', '1 plot: 02']) expect(text()).toContain(words);
    expect(text()).not.toMatch(/builder/i);
  });
});
