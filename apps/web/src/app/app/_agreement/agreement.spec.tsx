import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../../lib/api';
import { renderWithPrefs, replace } from '../../../test-utils';
import { type Member, MemberProvider } from '../member-context';
import { AddForMe } from './AddForMe';
import { AddForOwner } from './AddForOwner';
import { AgreementPage } from './AgreementPage';
import type { AgreementFull } from './agreement-types';
import { GivenScreen } from './GivenScreen';
import { GiveToBroker } from './GiveToBroker';
import { rememberPage, takeThen } from './then';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
const mocked = vi.mocked(api);
const DAY = 86_400_000;
const iso = (days: number) => new Date(Date.now() + days * DAY).toISOString();
const names = (en: string) => ({ en, hi: null, gu: null });
const flat = { purpose: 'SELL', form: 'FLAT', type: names('Flat'), city: names('Junagadh'), area: names('Zanzarda Road'), bhk: 3, size: 1250, unit: 'SQFT', price: 4_500_000, cover: null } as const;
const terms = { feeKind: 'PERCENT', fee: 1.5, days: 90, exclusive: false, words: null } as const;
const line = { en: 'Aangan only keeps the record.', hi: 'आंगन', gu: 'આંગન' };
const base: AgreementFull = {
  id: 'a1', number: 'AG-00007', kind: 'OWNER_BROKER', state: 'PENDING', mine: false, turn: 'ME', offered: false, other: 'Meena Shah', me: 'Bharat Properties', property: { ...flat }, terms, at: iso(-1), answerBy: iso(6), validUntil: null,
  no: 1, agreedNo: null, versions: [{ no: 1, mine: false, at: iso(-1), terms }], acts: [{ what: 'SENT', no: 1, mine: false, at: iso(-1), note: null, termsAt: iso(-1), moneyAt: iso(-1) }], acceptedAt: null, endedAt: null, line, phone: null, open: null, lent: null, listingId: null, customer: null, project: null, projectId: null, shop: null,
};
let answers: Record<string, unknown>;
let sent: { path: string; body: Record<string, unknown> }[];
let refuse: string | null;
let n = 0;
const show = async (ui: React.ReactElement, role: Member['role'] = 'CUSTOMER') => {
  const member: Member = { id: `a${++n}`, fullName: 'Kiran Vyas', email: 'kiran@example.com', role, status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 };
  renderWithPrefs(<MemberProvider value={member}>{ui}</MemberProvider>, { locale: 'en' });
  // Two answers one after the other.
  for (let i = 0; i < 3; i++) await act(async () => {});
};
const settle = () => act(async () => {});
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
const tap = async (name: string | RegExp) => {
  fireEvent.click(button(name));
  for (let i = 0; i < 3; i++) await act(async () => {});
};
const tick = async (name: RegExp) => {
  fireEvent.click(screen.getByRole('checkbox', { name }));
  await act(async () => {});
};

beforeEach(() => {
  answers = { '/agreements/a1': base, '/agreements/line': line };
  sent = [];
  refuse = null;
  replace.mockClear();
  mocked.mockImplementation(async (path, init) => {
    if (init?.method === 'POST') {
      sent.push({ path, body: init.body as Record<string, unknown> });
      if (refuse) return { ok: false, status: 409, error: { code: refuse } } as never;
      return { ok: true, data: (answers[`POST ${path}`] ?? undefined) as never };
    }
    const found = answers[path] ?? answers[path.split('?')[0] ?? ''];
    return (found ? { ok: true, data: found } : { ok: false, status: 404, error: { code: 'X' } }) as never;
  });
});
afterEach(cleanup);

describe('agreements (V4, Phase 3.9)', () => {
  it('Accept is off until both boxes are ticked; the version on the screen and the time of the ticks go along', async () => {
    await show(<AgreementPage id="a1" />);
    expect(screen.getByRole('heading', { name: 'Meena Shah would like you to sell this property' })).toBeTruthy();
    expect(document.querySelector('a[href^="tel:"]')).toBeNull();
    await tap('Accept');
    const card = screen.getByRole('dialog', { name: 'Accept this agreement?' });
    expect(card.textContent).toContain('Aangan only keeps the record.');
    expect(card.textContent).toContain('1.5% of the price');
    expect(button('Yes, I accept').disabled).toBe(true);
    await tick(/read all the terms/);
    expect(button('Yes, I accept').disabled).toBe(true);
    await tick(/not responsible for any payment/);
    refuse = 'AGREEMENT_CHANGED';
    await tap('Yes, I accept');
    expect(sent[0]).toMatchObject({ path: '/agreements/a1/accept', body: { no: 1, ticks: { terms: 0, money: 0, lang: 'en' } } });
    expect(screen.getByRole('dialog').textContent).toContain('It changed just now. Look again.');
  });

  it('other terms: only something else can be sent, no phone number in the words', async () => {
    await show(<AgreementPage id="a1" />);
    await tap('Ask for a change');
    expect(button('See it once more').disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Also agreed'), { target: { value: 'Call me 98250 12345' } });
    expect(button('See it once more').disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Also agreed'), { target: { value: '' } });
    await tap('2%');
    await tap('See it once more');
    await tick(/checked the terms/);
    await tick(/between us/);
    await tap('Send agreement');
    expect(sent[0]).toMatchObject({ path: '/agreements/a1/counter', body: { no: 1, terms: { feeKind: 'PERCENT', fee: 2, days: 90, exclusive: false, words: null } } });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('active: the number opens; new terms beside the old ones; it ends only with a reason', async () => {
    const two = { ...terms, fee: 1 };
    answers['/agreements/a1'] = { ...base, state: 'ACTIVE', turn: 'OTHER', no: 2, agreedNo: 1, versions: [{ no: 2, mine: true, at: iso(0), terms: two }, ...base.versions], phone: '+919825012345', validUntil: iso(80) };
    await show(<AgreementPage id="a1" />);
    expect(document.querySelector('a[href="tel:+919825012345"]')).toBeTruthy();
    expect(document.querySelector('a[href^="https://wa.me/919825012345?text="]')?.getAttribute('href')).toContain('AG-00007');
    expect([screen.getByRole('heading', { name: 'New terms' }), screen.getByRole('heading', { name: 'Terms that count now' })].map((h) => h.parentElement?.querySelector('dd')?.textContent)).toEqual(['1% of the price', '1.5% of the price']);
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
    await tap('End it');
    const card = within(screen.getByRole('dialog'));
    const end = card.getByRole<HTMLButtonElement>('button', { name: 'End it' });
    expect(end.disabled).toBe(true);
    fireEvent.change(card.getByLabelText('Reason'), { target: { value: 'Sold it myself' } });
    fireEvent.click(end);
    await act(async () => {});
    expect(sent).toEqual([{ path: '/agreements/a1/end', body: { reason: 'Sold it myself' } }]);
  });

  it('sell with a broker: choose, more brokers in the same order, terms, last look, sent', async () => {
    const broker = (i: number) => ({ pick: `p${i}`, name: `Broker ${i}`, city: 'Junagadh', office: i === 1 ? 'Mehta Estate' : null, years: i === 1 ? 12 : null, photo: null, sold: 0, areas: [], verified: i === 1, since: iso(-90) });
    answers['/my-listings/l1'] = { ...flat, id: 'l1', status: 'LIVE', typeId: 't', files: [], helping: null };
    answers['/my-listings/l1/broker'] = { agreement: null };
    answers['/brokers'] = { items: [broker(1), broker(2)], more: true, area: names('Zanzarda Road'), seed: 5 };
    answers['POST /agreements'] = { id: 'a9' };
    vi.useFakeTimers();
    await show(<GiveToBroker id="l1" />);
    await act(async () => vi.advanceTimersByTimeAsync(10));
    vi.useRealTimers();
    expect(screen.getAllByText('RERA checked')).toHaveLength(1);
    answers['/brokers'] = { items: [broker(3)], more: false, area: null, seed: 5 };
    await tap('Show more');
    expect(mocked.mock.calls.at(-1)?.[0]).toBe('/brokers?listingId=l1&page=1&seed=5');
    expect(screen.getAllByRole('button', { name: /^Choose: / })).toHaveLength(3);
    await tap('Choose: Broker 3');
    expect(button('See it once more').disabled).toBe(true);
    await tap('Rupees');
    fireEvent.change(screen.getByLabelText('Amount in rupees'), { target: { value: '50000' } });
    await tap('Only the broker');
    await tap('See it once more');
    await tick(/checked the terms/);
    await tick(/between us/);
    await tap('Send agreement');
    expect(sent).toMatchObject([{ path: '/agreements', body: { listingId: 'l1', pick: 'p3', terms: { feeKind: 'AMOUNT', fee: 50_000, days: 90, exclusive: true, words: null } } }]);
    expect(replace).toHaveBeenCalledWith('/app/agreements/a9');
  });

  it('given already, or not live: no second broker', async () => {
    answers['/my-listings/l1'] = { ...flat, id: 'l1', status: 'LIVE', typeId: 't', files: [], helping: null };
    answers['/my-listings/l1/broker'] = { agreement: { id: 'a1' } };
    await show(<GiveToBroker id="l1" />);
    expect(replace).toHaveBeenCalledWith('/app/agreements/a1');
    cleanup();
    answers['/my-listings/l1/broker'] = { agreement: null };
    answers['/my-listings/l1'] = { ...flat, id: 'l1', status: 'SOLD', files: [] };
    await show(<GiveToBroker id="l1" />);
    expect(replace).toHaveBeenLastCalledWith('/app/with-broker');
  });

  it('"Add a property for me": the link of the owner, and what the helper sees', async () => {
    answers['/helping'] = [
      { id: 'h1', code: 'ABCDEFGH', state: 'OPEN', helper: null, until: iso(7), agreementId: null },
      { id: 'h2', code: 'BCDEFGHJ', state: 'SENT', helper: 'Kiran', until: iso(5), agreementId: 'a1' },
    ];
    await show(<AddForMe />);
    expect(decodeURIComponent(document.querySelector('a[href^="https://wa.me/"]')?.getAttribute('href') ?? '')).toContain('/app/add-for/ABCDEFGH');
    expect(screen.getByRole('link', { name: 'Read and answer' }).getAttribute('href')).toBe('/app/agreements/a1');
    cleanup();
    answers['/helping/ABCDEFGH'] = { owner: 'Meena Shah', state: 'OPEN', listingId: null };
    answers['/lists/PROPERTY'] = [{ id: 't1', form: 'FLAT', ...names('Flat') }];
    answers['POST /helping/ABCDEFGH/start'] = { id: 'l5' };
    await show(<AddForOwner code="ABCDEFGH" />);
    expect(screen.getByRole('heading', { name: 'Add a property for Meena Shah' })).toBeTruthy();
    await tap('Flat');
    expect(sent.at(-1)).toEqual({ path: '/helping/ABCDEFGH/start', body: { purpose: 'SELL', typeId: 't1' } });
    expect(replace).toHaveBeenCalledWith('/app/listings/l5/edit');
    cleanup();
    answers['/helping/ABCDEFGH'] = { owner: '', state: 'GONE', listingId: null };
    await show(<AddForOwner code="ABCDEFGH" />);
    expect(screen.getByText('This link does not work any more')).toBeTruthy();
  });

  it('after the login only the two kinds of links that people send open again, once', () => {
    window.sessionStorage.setItem('aangan:then', '/app/add-for/ABCDEFGH');
    expect([takeThen(), takeThen()]).toEqual(['/app/add-for/ABCDEFGH', null]);
    window.sessionStorage.setItem('aangan:then', '/app/find/01992000-0000-7000-8000-000000000101');
    expect(takeThen()).toBe('/app/find/01992000-0000-7000-8000-000000000101');
    window.sessionStorage.setItem('aangan:then', '/app/agreements/01992000-0000-7000-8000-000000000101');
    expect(takeThen()).toBe('/app/agreements/01992000-0000-7000-8000-000000000101');
    rememberPage('/app/home-setup');
    expect(takeThen()).toBe('/app/home-setup');
    for (const bad of ['//evil.example', '/app/find/../settings', '/app/settings', '/app/add-for/../settings']) {
      window.sessionStorage.setItem('aangan:then', bad);
      expect(takeThen()).toBeNull();
    }
  });

  describe('broker to broker (Phase 5.6)', () => {
    const open = { id: 'l1', typeId: null, confirmedAt: null, negotiating: false, sold: false, saved: false, mine: false, by: 'BROKER', files: [], near: null, prices: [], rating: null, reported: false, asked: null, broker: false, like: [], ...flat };
    const both: AgreementFull = { ...base, kind: 'BROKER_BROKER', other: 'Hiren Joshi', terms: { ...terms, fee: 40 }, versions: [{ no: 1, mine: false, at: iso(-1), terms: { ...terms, fee: 40 } }] };

    it('the terms are a part of the commission, without "who sells it"; the one who gave it sends the link without a word about the property', async () => {
      answers['/agreements/a1'] = both;
      await show(<AgreementPage id="a1" />, 'BROKER');
      expect(screen.getByRole('heading', { name: 'Hiren Joshi gives you this property to sell' })).toBeTruthy();
      expect(screen.getAllByText('40% of the commission').length).toBeGreaterThan(0);
      expect(screen.queryByText('Who sells it')).toBeNull();
      expect(screen.queryByText('Deal and commission')).toBeNull();
      cleanup();
      answers['/agreements/a1'] = { ...both, mine: true, turn: 'OTHER', listingId: 'l1' };
      await show(<AgreementPage id="a1" />, 'BROKER');
      const link = decodeURIComponent(screen.getByRole<HTMLAnchorElement>('link', { name: 'Send on WhatsApp' }).href);
      expect(link).toMatch(/^https:\/\/wa\.me\/\?text=I sent you agreement AG-00007 on Aangan\. Log in to read it: \S+\/app\/agreements\/a1$/);
      expect(link).not.toMatch(/Flat|Zanzarda|45/);
    });

    it('active: the property as everybody sees it, and each side writes down once that the deal is done', async () => {
      const act = (what: 'DEAL_DONE' | 'FEE_PAID', mine: boolean) => ({ what, no: 1, mine, at: iso(0), note: null, termsAt: null, moneyAt: null });
      answers['/agreements/a1'] = { ...both, state: 'ACTIVE', turn: null, agreedNo: 1, validUntil: iso(80), answerBy: null, phone: '+919800000001', lent: open as never, acts: [...both.acts, act('DEAL_DONE', false)] };
      await show(<AgreementPage id="a1" />, 'BROKER');
      const card = within(screen.getByRole('region', { name: 'Deal and commission' }));
      expect(card.getAllByText('Not yet')).toHaveLength(3);
      await tap('Deal is done');
      expect(sent).toEqual([]);
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Deal is done' }));
      for (let i = 0; i < 3; i++) await settle();
      expect(sent).toEqual([{ path: '/agreements/a1/mark', body: { what: 'DEAL_DONE' } }]);
      expect(screen.queryByRole('dialog')).toBeNull();
      cleanup();
      answers['/agreements/a1'] = { ...both, state: 'ENDED', turn: null, agreedNo: 1, answerBy: null, acts: [...both.acts, act('DEAL_DONE', true), act('FEE_PAID', true)] };
      await show(<AgreementPage id="a1" />, 'BROKER');
      expect(within(screen.getByRole('region', { name: 'Deal and commission' })).queryByRole('button')).toBeNull();
    });

    it("what a customer looks for: the other broker reads the wish and that the name stays away; the sender gets to the customer", async () => {
      const wish = { ...both, kind: 'NEED' as const, property: { ...flat, form: null, city: null, size: null, unit: null, price: 5_000_000 } };
      answers['/agreements/a1'] = wish;
      await show(<AgreementPage id="a1" />, 'BROKER');
      const main = document.body.textContent ?? '';
      for (const text of ['has a customer and asks you for a property', 'Wants to buy: 3 BHK Flat, Zanzarda Road', 'Up to ₹50 lakh', 'Who the customer is stays with', 'For the one with the property']) expect(main).toContain(text);
      expect(screen.queryByRole('link', { name: /Customer:/ })).toBeNull();
      cleanup();
      answers['/agreements/a1'] = { ...wish, mine: true, turn: 'OTHER', customer: { id: 'c1', name: 'Zaver Malaviya' } };
      await show(<AgreementPage id="a1" />, 'BROKER');
      expect(screen.getByRole('link', { name: 'Customer: Zaver Malaviya' }).getAttribute('href')).toBe('/app/customers/c1');
      expect(document.body.textContent).toContain("Your customer's name and number are never shown to the other broker.");
    });

    it('a broker chooses another one by name or ID; who has it already can not be chosen again', async () => {
      answers['/my-listings/l1'] = { ...open, status: 'LIVE' };
      const one = { photo: null, office: null, years: null, sold: 0, city: 'Junagadh', verified: false, since: iso(-30) };
      answers['/brokers'] = { items: [{ ...one, pick: 'p1', name: 'Hiren Joshi', code: 482913, asked: false }, { ...one, pick: 'p2', name: 'Naran Bhai', code: null, asked: true }], more: false, area: null, seed: 1 };
      await show(<GiveToBroker id="l1" />, 'BROKER');
      expect(mocked.mock.calls.some(([path]) => path === '/my-listings/l1/broker')).toBe(false);
      expect(await screen.findByText('ID 482 913')).toBeTruthy();
      expect(button('Asked: Naran Bhai').disabled).toBe(true);
      await tap('Choose: Hiren Joshi');
      expect(screen.queryByText('Who may sell it?')).toBeNull();
      expect(button('See it once more').disabled).toBe(true);
      await tap('50%');
      await tap('See it once more');
      await tick(/I have checked/);
      await tick(/The money is between us/);
      answers['POST /agreements'] = { id: 'a9' };
      await tap('Send agreement');
      expect(sent.at(-1)).toMatchObject({ path: '/agreements', body: { pick: 'p1', terms: { feeKind: 'PERCENT', fee: 50, exclusive: false } } });
      expect(replace).toHaveBeenCalledWith('/app/agreements/a9');
    });

    it('"Given to me": every property with who gave it, for how much and until when; empty says how one comes', async () => {
      answers['/agreements/properties'] = { items: [{ id: 'a1', number: 'AG-00007', kind: 'BROKER_BROKER', from: 'Hiren Joshi', terms: { ...terms, fee: 40 }, validUntil: iso(80), property: open }], total: 1, page: 1, limit: 20, before: null, after: null };
      await show(<GivenScreen />, 'BROKER');
      expect(screen.getByRole<HTMLAnchorElement>('link', { name: /Flat/ }).getAttribute('href')).toBe('/app/agreements/a1');
      expect(screen.getByText('Hiren Joshi')).toBeTruthy();
      expect(screen.getByText(/40% of the commission/)).toBeTruthy();
      cleanup();
      answers['/agreements/properties'] = { items: [], total: 0, page: 1, limit: 20, before: null, after: null };
      await show(<GivenScreen />, 'BROKER');
      expect(screen.getByText('Nothing given to you yet')).toBeTruthy();
    });
  });
});
