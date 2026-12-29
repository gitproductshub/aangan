import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../../lib/api';
import { renderWithPrefs, replace } from '../../../test-utils';
import { RecordScreen } from '../_admin/RecordScreen';
import { AgreementPage } from '../_agreement/AgreementPage';
import type { AgreementFull } from '../_agreement/agreement-types';
import { ProjectVendors } from '../_agreement/WithBroker';
import { type Member, MemberProvider } from '../member-context';
import { Promote } from '../_projects/Promote';
import { GiveWork } from './GiveWork';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
const mocked = vi.mocked(api);
const iso = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
const names = (en: string) => ({ en, hi: null, gu: null });
const place = { city: names('Junagadh'), area: names('Zanzarda Road') };
const looked = { id: 'p1', name: 'Shanti Heights', kinds: ['FLAT' as const], stage: 'BUILDING' as const, readyBy: '2028-06', ...place, cover: null, from: null, address: 'Near the ring road', about: 'Two towers.', amenities: [], files: [], units: { total: 0, free: 0, from: null, types: [] }, plots: [], progress: null, plan: [] };
const terms = { feeKind: 'AMOUNT', fee: 450_000, days: 90, exclusive: false, words: 'Kitchen and wardrobes for 12 flats.' } as const;
const asked: AgreementFull = {
  id: 'w1', number: 'AG-00041', kind: 'WORK', state: 'PENDING', mine: false, turn: 'ME', offered: false, other: 'Shanti Developers', me: 'Kala Interiors', terms, at: iso(-1), answerBy: iso(6), validUntil: null,
  property: { purpose: 'SELL', form: null, type: null, ...place, bhk: null, size: null, unit: null, price: null, cover: null, project: { name: 'Shanti Heights', kinds: ['FLAT'], units: null } },
  no: 1, agreedNo: null, versions: [{ no: 1, mine: false, at: iso(-1), terms }], acts: [{ what: 'SENT', no: 1, mine: false, at: iso(-1), note: null, termsAt: iso(-1), moneyAt: iso(-1) }], acceptedAt: null, endedAt: null, line: { en: 'Aangan only keeps the record.', hi: '', gu: '' }, phone: null, open: null, lent: null, listingId: null, customer: null, project: null, projectId: null, shop: null,
};
let answers: Record<string, unknown>;
let sent: { path: string; body: Record<string, unknown> }[];
let refuse: string | null;
const wait = async () => {
  for (let i = 0; i < 4; i++) await act(async () => new Promise((done) => setTimeout(done)));
};
const show = async (ui: React.ReactElement, role: Member['role'] = 'BUILDER') => {
  renderWithPrefs(<MemberProvider value={{ id: 'm1', fullName: 'Hitesh Shah', email: 'h@example.com', role, status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 }}>{ui}</MemberProvider>, { locale: 'en' });
  await wait();
};
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
const tap = async (el: HTMLElement) => {
  fireEvent.click(el);
  await wait();
};
const text = () => document.body.textContent ?? '';

beforeEach(() => {
  answers = { '/agreements/w1': asked, '/agreements/line': asked.line, '/agreements/numbers': { waiting: 2 }, '/builder/projects/p1': { ...looked, status: 'LIVE' }, '/builder/projects/p1/vendors/choose': { items: [{ pick: 'k1', name: 'Kala Interiors', city: 'Junagadh', since: iso(-90), asked: false, shop: null }, { pick: 'k2', name: 'Vijli Electric', city: 'Junagadh', since: iso(-9), asked: true, shop: null }], categories: [{ id: 'c1', ...names('Interior') }, { id: 'c2', ...names('Electric') }], more: false, seed: 5 } };
  sent = [];
  refuse = null;
  mocked.mockImplementation(async (path, init) => {
    if (init?.method === 'POST') {
      sent.push({ path, body: init.body as Record<string, unknown> });
      return (refuse ? { ok: false, status: 409, error: { code: refuse } } : { ok: true, data: { id: 'w9' } }) as never;
    }
    const found = answers[path] ?? answers[path.split('?')[0] ?? ''];
    return (found ? { ok: true, data: found } : { ok: false, status: 404, error: { code: 'X' } }) as never;
  });
});
afterEach(cleanup);

describe('the work on a project to a vendor (V4-2, P6; Phase 6.8)', () => {
  it('first a vendor, then the work and its price; both are needed', async () => {
    await show(<GiveWork id="p1" />);
    expect(text()).toContain('Shanti Heights');
    expect(screen.getByLabelText('Search a shop or vendor by name')).toBeTruthy();
    expect(button(/Vijli Electric/).disabled).toBe(true);
    await tap(button('Choose: Kala Interiors'));
    expect(text()).toContain('Missing: the work and its price');
    for (const never of ['Percent', 'Who may sell it?']) expect(screen.queryByText(never)).toBeNull();
    fireEvent.change(screen.getByLabelText(/^Amount in rupees/), { target: { value: '450000' } });
    expect(button('See it once more').disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/^The work/), { target: { value: 'Kitchen, call 98250 12345' } });
    expect(button('See it once more').disabled).toBe(true);
    expect(text()).not.toContain('Missing: the work and its price');
    fireEvent.change(screen.getByLabelText(/^The work/), { target: { value: terms.words } });
    await tap(button('See it once more'));
    expect(screen.getByRole('dialog').textContent).toContain('Price of the work');
    for (const box of screen.getAllByRole('checkbox')) await tap(box);
    refuse = 'VENDOR_GONE';
    await tap(button('Send agreement'));
    expect(screen.getByRole('dialog').textContent).toContain('This vendor can not take it now.');
    refuse = null;
    await tap(button('Send agreement'));
    expect(sent.at(-1)).toMatchObject({ path: '/builder/projects/p1/vendors', body: { pick: 'k1', terms } });
    expect(replace).toHaveBeenCalledWith('/app/agreements/w9');
  });

  it('a vendor with a shop (Phase 8.5): its name, its work, stars and badge, the way to its page; one kind of work alone', async () => {
    const shop = { id: 's1', name: 'Rangoli Interiors', photo: null, categories: [names('Interior'), names('Furniture')], verified: true, rating: { stars: 4.5, n: 12 } };
    answers['/builder/projects/p1/vendors/choose'] = { items: [{ pick: 'k3', name: 'Kalaben Solanki', city: 'Junagadh', since: iso(-90), asked: false, shop }], categories: [{ id: 'c1', ...names('Interior') }, { id: 'c2', ...names('Electric') }], more: false, seed: 5 };
    await show(<GiveWork id="p1" />, 'DEVELOPER');
    for (const words of ['Rangoli Interiors', 'Kalaben Solanki  ·  Junagadh', 'Interior  ·  Furniture', '4.5']) expect(text()).toContain(words);
    expect(screen.getByRole('link', { name: 'See the shop: Rangoli Interiors' }).getAttribute('href')).toBe('/vendors/s1');
    answers['/builder/projects/p1/vendors/choose'] = { items: [], categories: [{ id: 'c1', ...names('Interior') }, { id: 'c2', ...names('Electric') }], more: false, seed: 5 };
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'c2' } });
    await wait();
    expect(mocked.mock.calls.some(([path]) => path.includes('category=c2'))).toBe(true);
    expect(text()).toContain('No vendor for this work here');
    answers['/builder/projects/p1/vendors/choose'] = { items: [{ pick: 'k3', name: 'Kalaben Solanki', city: 'Junagadh', since: iso(-90), asked: false, shop }], categories: [], more: false, seed: 5 };
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '' } });
    await wait();
    await tap(button('Choose: Rangoli Interiors'));
    expect(text()).toContain('Kalaben Solanki');
    cleanup();
    answers['/agreements/w1'] = { ...asked, mine: true, turn: 'OTHER', shop: { id: 's1', name: shop.name } };
    await show(<AgreementPage id="w1" />, 'DEVELOPER');
    expect(screen.getByRole('link', { name: 'See the shop' }).getAttribute('href')).toBe('/vendors/s1');
  });

  it('a project that is not up goes back to its own page', async () => {
    answers['/builder/projects/p1'] = { ...looked, status: 'WAITING' };
    await show(<GiveWork id="p1" />);
    expect(replace).toHaveBeenCalledWith('/app/projects/p1');
  });

  it('the vendor reads the work and the price; after the yes the page of the project, never units', async () => {
    await show(<AgreementPage id="w1" />, 'VENDOR');
    expect(screen.getByRole('heading', { name: 'Shanti Developers asks you for this work' })).toBeTruthy();
    for (const words of ['Kitchen and wardrobes for 12 flats.', 'Price of the work', '4,50,000', 'The page of the project and the number open']) expect(text()).toContain(words);
    for (const never of ['Whole project', 'Commission', 'Who sells it']) expect(text()).not.toContain(never);
    expect(button('Ask for a change')).toBeTruthy();
    cleanup();
    answers['/agreements/w1'] = { ...asked, state: 'ACTIVE', turn: null, agreedNo: 1, answerBy: null, validUntil: iso(80), phone: '+919800000001', project: looked };
    await show(<AgreementPage id="w1" />, 'VENDOR');
    expect(text()).toContain('Near the ring road');
    expect(screen.queryByRole('region', { name: 'Units' })).toBeNull();
    expect(mocked.mock.calls.some(([path]) => /units|deals|claims/.test(path))).toBe(false);
  });

  it('on the page of the project: its vendors and the link for everybody; Super Admin: the record', async () => {
    answers['/builder/projects/p1/vendors'] = { items: [{ id: 'w1', name: 'Kala Interiors', state: 'ACTIVE', until: iso(80), asks: false }] };
    await show(
      <>
        <ProjectVendors id="p1" live />
        <Promote id="p1" name="Shanti Heights" />
      </>,
    );
    expect(screen.getByRole('link', { name: 'Give work to one more vendor' }).getAttribute('href')).toBe('/app/projects/p1/vendors');
    expect(decodeURIComponent(screen.getByRole<HTMLAnchorElement>('link', { name: 'Send on WhatsApp' }).href)).toContain('Shanti Heights: http://localhost:3000/projects/p1');
    const write = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: write }, configurable: true });
    await tap(button('Copy the link'));
    expect(write).toHaveBeenCalledWith('http://localhost:3000/projects/p1');
    cleanup();
    const person = (fullName: string, role: string) => ({ id: fullName, fullName, role, city: 'Junagadh', email: 'x@example.com', phone: null, closed: false });
    answers['/admin/agreements/w1'] = { ...asked, mine: true, me: 'Shanti Developers', other: 'Kala Interiors', from: person('Shanti Developers', 'BUILDER'), to: person('Kala Interiors', 'VENDOR'), listing: null, project: { id: 'p1', there: true, deletedAt: null, address: 'Near the ring road' }, deals: [], test: false };
    await show(<RecordScreen id="w1" />, 'SUPER_ADMIN');
    expect(screen.getByRole('heading', { name: 'Shanti Developers gave work on a project to Kala Interiors' })).toBeTruthy();
  });
});
