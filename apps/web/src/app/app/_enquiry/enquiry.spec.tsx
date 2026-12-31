import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../../lib/api';
import { dateText } from '../../../lib/date';
import { renderWithPrefs } from '../../../test-utils';
import type { OpenLine } from '../_find/find-types';
import { type Member, MemberProvider } from '../member-context';
import { FoundShop } from '../_find/FoundShop';
import { ContactCard } from './ContactCard';
import { EnquiriesScreen } from './EnquiriesScreen';
import { EnquiryPage } from './EnquiryPage';
import type { EnquiryFull } from './enquiry-types';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
// The box itself has its own tests: here it says Success on a tap.
vi.mock('../../../components/Captcha', () => ({ Captcha: ({ onToken }: { onToken: (t: string) => void }) => <button onClick={() => onToken('tok')}>I am human</button> }));
const mocked = vi.mocked(api);
const DAY = 86_400_000;
const flat = { id: 'l1', purpose: 'SELL', sold: false, typeId: 't', type: { id: '', en: 'Flat', hi: null, gu: null }, form: 'FLAT', city: { id: '', en: 'Junagadh', hi: null, gu: null }, area: { id: '', en: 'Zanzarda Road', hi: null, gu: null }, bhk: 3, size: 1250, unit: 'SQFT', price: 4_500_000, deposit: null, furnishing: null, tenants: [], cover: null, confirmedAt: null, negotiating: false, saved: false, mine: false } as unknown as OpenLine;
const base: EnquiryFull = { id: 'e1', side: 'out', at: new Date(Date.now() - DAY).toISOString(), name: 'Meera Joshi', property: flat, project: null, toShop: false, shop: null, words: null, contact: null, visit: null, status: null, fresh: false, waits: false, phone: '+919876543210', note: null, autoReply: 'Call after 6.', rating: null, broker: false };
let one: EnquiryFull;
let lines: EnquiryFull[];
let asked: string[];
let sent: { path: string; body: unknown }[];
let refuse: string | null;
let shops: number;
const shop = { id: 's1', name: 'Soni Interiors', city: 'Junagadh', photo: null, picture: null, categories: [{ en: 'Interior', hi: null, gu: null }], areas: [], address: null, opensAt: null, closesAt: null, closedDays: [], pin: null, services: [], files: [], verified: false, rating: null, reviews: { n: 0, stars: null, spread: [], points: [] } };
const toShop: EnquiryFull = { ...base, property: null, toShop: true, shop, words: 'Kitchen, 90 sq ft', name: 'Soni Interiors' };
let n = 0;
const show = async (ui: React.ReactElement, role: Member['role'] = 'CUSTOMER') => {
  const member: Member = { id: `q${++n}`, fullName: 'Kiran Vyas', email: 'kiran@example.com', role, status: 'ACTIVE', sessionKind: 'remembered', demo: null, rowsPerPage: 20 };
  renderWithPrefs(<MemberProvider value={member}>{ui}</MemberProvider>, { locale: 'en' });
  await act(async () => {});
};
const tap = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
  await act(async () => {});
};

beforeEach(() => {
  one = base;
  lines = [base];
  asked = [];
  sent = [];
  refuse = null;
  shops = 0;
  mocked.mockImplementation(async (path, init) => {
    if (init?.method === 'POST') {
      sent.push({ path, body: init.body });
      if (refuse) return { ok: false, status: 400, error: { code: refuse } } as never;
      return { ok: true, data: (path === '/enquiries' ? one : undefined) as never };
    }
    asked.push(path);
    const data = path === '/enquiries/numbers' ? { in: 2, out: 0, shops } : path === '/enquiries/auto-reply' ? { text: null } : path.startsWith('/site/vendors/') ? shop : path.startsWith('/enquiries/of-shop/') ? { id: null } : path.startsWith('/enquiries?') ? { items: lines, total: lines.length } : one;
    return { ok: true, data: data as never };
  });
});
afterEach(cleanup);

describe('contact with an owner (V3-4, Phase 3.7)', () => {
  it('no number before the enquiry; the check first, then the number, WhatsApp with the property, the words of the owner', async () => {
    await show(<ContactCard listing={{ id: 'l1', by: 'CUSTOMER', asked: null, broker: false }} about={null}>{null}</ContactCard>);
    expect(asked).toEqual([]);
    expect(document.querySelector('a[href^="tel:"]')).toBeNull();
    await tap('Call');
    expect(screen.getByText(/Your name and number go to the owner/)).toBeTruthy();
    const go = screen.getByRole('button', { name: 'Show the number' }) as HTMLButtonElement;
    expect(go.disabled).toBe(true);
    await tap('I am human');
    await tap('Show the number');
    expect(sent).toEqual([{ path: '/enquiries', body: { listingId: 'l1', captchaToken: 'tok' } }]);
    expect(screen.getByText('+91 98765 43210')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Call' }).getAttribute('href')).toBe('tel:+919876543210');
    const wa = new URL(screen.getByRole('link', { name: 'WhatsApp' }).getAttribute('href') ?? '');
    expect(wa.origin + wa.pathname).toBe('https://wa.me/919876543210');
    expect(wa.searchParams.get('text')).toContain('3 BHK Flat, Zanzarda Road, Junagadh');
    expect(wa.searchParams.get('text')).toContain('/app/find/l1');
    expect(screen.getByText('Call after 6.')).toBeTruthy();
  });

  it('the daily number is full: one plain line, the check starts again', async () => {
    refuse = 'ENQUIRY_DAY_FULL';
    await show(<ContactCard listing={{ id: 'l1', by: 'CUSTOMER', asked: null, broker: false }} about={null}>{null}</ContactCard>);
    await tap('WhatsApp');
    await tap('I am human');
    await tap('Show the number');
    expect(screen.getByRole('alert').textContent).toBe('Enough for today. Ask tomorrow.');
    expect((screen.getByRole('button', { name: 'Show the number' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('"Book a visit" goes straight on to day and hour; a full hour in Indian time is sent', async () => {
    await show(<ContactCard listing={{ id: 'l1', by: 'CUSTOMER', asked: null, broker: false }} about={null}>{null}</ContactCard>);
    await tap('Book a visit');
    await tap('I am human');
    await tap('Show the number');
    const send = () => screen.getByRole('button', { name: 'Send this time' }) as HTMLButtonElement;
    expect(send().disabled).toBe(true);
    const days = screen.getByRole('group', { name: 'Which day?' }).querySelectorAll('button');
    expect(days.length).toBeGreaterThanOrEqual(13);
    fireEvent.click(days[2]!);
    fireEvent.click(screen.getByRole('button', { name: /^11:00.AM$/ }));
    await tap('Send this time');
    const visit = sent.at(-1) as { path: string; body: { at: string } };
    expect(visit.path).toBe('/enquiries/e1/visit');
    expect(visit.body.at).toMatch(/T05:30:00/);
  });
});

describe('one enquiry (P5, Common p3)', () => {
  const at = new Date(Date.now() + 3 * DAY).toISOString();

  it('the owner: opened is told, calling makes it "Contacted", status and note are his own', async () => {
    one = { ...base, side: 'in', status: 'NEW', fresh: true, waits: false, autoReply: null };
    await show(<EnquiryPage id="e1" />);
    expect(sent.map((s) => s.path)).toEqual(['/enquiries/e1/opened']);
    expect(screen.getByText(`Asked on ${dateText(base.at)}`)).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: 'WhatsApp' }));
    await act(async () => {});
    expect(sent.at(-1)).toEqual({ path: '/enquiries/e1/status', body: { status: 'CONTACTED' } });
    const save = screen.getByRole('button', { name: 'Save note' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('My note'), { target: { value: 'Wants it soon' } });
    await tap('Save note');
    expect(sent.at(-1)).toEqual({ path: '/enquiries/e1/note', body: { text: 'Wants it soon' } });
  });

  it('who asked sees no status and no note', async () => {
    await show(<EnquiryPage id="e1" />);
    expect(screen.queryByLabelText('My note')).toBeNull();
    expect(screen.queryByText('Contacted')).toBeNull();
    expect(sent).toEqual([]);
  });

  it('a visit: only the other one answers; a day that is over takes a new time', async () => {
    one = { ...base, visit: { at, state: 'ASKED', mine: false } };
    await show(<EnquiryPage id="e1" />);
    await tap('Yes, this suits me');
    expect(sent.at(-1)).toEqual({ path: '/enquiries/e1/visit/answer', body: { at, yes: true } });
    cleanup();
    one = { ...base, visit: { at, state: 'ASKED', mine: true } };
    await show(<EnquiryPage id="e1" />);
    expect(screen.queryByRole('button', { name: 'Yes, this suits me' })).toBeNull();
    expect(screen.getByText('Waiting for an answer from Meera Joshi.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Call it off' })).toBeTruthy();
    cleanup();
    one = { ...base, visit: { at: base.at, state: 'AGREED', mine: true } };
    await show(<EnquiryPage id="e1" />);
    expect(screen.queryByRole('button', { name: 'Call it off' })).toBeNull();
    expect(screen.getByRole('button', { name: 'New visit' })).toBeTruthy();
  });

  it('a closed account and a closed property: no number, no visit', async () => {
    one = { ...base, name: null, phone: null, property: null };
    await show(<EnquiryPage id="e1" />);
    expect(screen.getAllByText('This account is closed').length).toBeGreaterThan(0);
    expect(document.querySelector('a[href^="tel:"]')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Book a visit' })).toBeNull();
  });
});

describe('all enquiries', () => {
  it('for my property first, with the number that waits; status filters; "I asked" has no status', async () => {
    lines = [{ ...base, side: 'in', status: 'NEW', fresh: true, waits: false }];
    await show(<EnquiriesScreen property="l1" />);
    expect(asked.find((p) => p.includes('?'))).toMatch(/^\/enquiries\?side=in&listingId=l1&/);
    expect(screen.getByRole('link', { name: /Meera Joshi/ }).getAttribute('href')).toBe('/app/enquiries/e1');
    expect(screen.getByRole('button', { name: 'For my property (2)' })).toBeTruthy();
    await tap('Closed');
    expect(asked.filter((p) => p.includes('?')).at(-1)).toContain('status=CLOSED');
    lines = [];
    await tap('I asked');
    expect(asked.filter((p) => p.includes('?')).at(-1)).toMatch(/^\/enquiries\?side=out&/);
    expect(screen.queryByRole('button', { name: 'Closed' })).toBeNull();
    expect(screen.getByText('You did not ask yet')).toBeTruthy();
  });

  it('the words to everybody who asks', async () => {
    await show(<EnquiriesScreen property={null} />);
    await tap('Write');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Please call after 6.' } });
    await tap('Save');
    expect(sent).toEqual([{ path: '/enquiries/auto-reply', body: { text: 'Please call after 6.' } }]);
  });
});

describe('the shop of a vendor (P6, V4-7; Phase 8.3)', () => {
  it('a customer writes what he needs, or nothing; then the number opens, no visit, and who is not responsible', async () => {
    one = toShop;
    await show(<FoundShop id="s1" />);
    expect(document.querySelector('a[href^="tel:"]')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Book a visit' })).toBeNull();
    expect(screen.getByText(/Price and payment are only between you and the shop. Aangan is not responsible./)).toBeTruthy();
    await tap('Call');
    fireEvent.change(screen.getByLabelText('What do you need?'), { target: { value: 'Kitchen, 90 sq ft' } });
    await tap('I am human');
    await tap('Show the number');
    expect(sent).toEqual([{ path: '/enquiries', body: { shopId: 's1', words: 'Kitchen, 90 sq ft', captchaToken: 'tok' } }]);
    expect(screen.getByRole('link', { name: 'Call' }).getAttribute('href')).toBe('tel:+919876543210');
    const wa = new URL(screen.getByRole('link', { name: 'WhatsApp' }).getAttribute('href') ?? '').searchParams.get('text');
    expect(wa).toContain('Soni Interiors, Junagadh');
    expect(wa).toContain('/vendors/s1');
    expect(screen.queryByText('Come and see it')).toBeNull();
  });

  it('the vendor sees who asked and what is needed; no tabs, no visits', async () => {
    lines = [
      { ...toShop, side: 'in', name: 'Kiran Joshi', status: 'NEW', fresh: true, waits: false },
      { ...toShop, id: 'e2', side: 'in', name: 'Meena Shah', status: 'CONTACTED', words: null },
    ];
    await show(<EnquiriesScreen property={null} />, 'VENDOR');
    expect(asked.some((p) => p.startsWith('/enquiries?side=in'))).toBe(true);
    expect(screen.queryByRole('radio', { name: /I asked/ })).toBeNull();
    const [first, second] = screen.getAllByRole('listitem');
    expect(first?.textContent).toMatch(/Kiran Joshi.*New.*Kitchen, 90 sq ft/);
    expect(second?.textContent).toMatch(/Meena Shah.*Contacted.*Wants to talk to you/);
    lines = [];
    cleanup();
    await show(<EnquiriesScreen property={null} />, 'VENDOR');
    expect(screen.getByRole('link', { name: 'My shop' }).getAttribute('href')).toBe('/app/shop');
  });

  it('one of them: words, number, state and note; the customer has his words and the shop', async () => {
    one = { ...toShop, side: 'in', name: 'Kiran Joshi', status: 'NEW', autoReply: null };
    await show(<EnquiryPage id="e1" />, 'VENDOR');
    expect(screen.getByRole('heading', { name: 'What is needed' }).nextSibling?.textContent).toBe('Kitchen, 90 sq ft');
    expect(screen.getByText(/only between you and the customer/)).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: 'Call' }));
    await act(async () => {});
    expect(sent).toContainEqual({ path: '/enquiries/e1/status', body: { status: 'CONTACTED' } });
    cleanup();
    one = toShop;
    await show(<EnquiryPage id="e1" />);
    expect(screen.getByRole('heading', { name: 'You wrote' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Soni Interiors, Junagadh/ }).getAttribute('href')).toBe('/app/find/vendors/s1');
    expect(screen.queryByText('How far are you?')).toBeNull();
  });
});

describe('a broker or a builder asks a shop (Phase 8.9)', () => {
  it('asks like a customer, and the way to the shops stands on his enquiries only once he asked one', async () => {
    one = toShop;
    await show(<FoundShop id="s1" />, 'BUILDER');
    await tap('Call');
    await tap('I am human');
    await tap('Show the number');
    expect(sent).toEqual([{ path: '/enquiries', body: { shopId: 's1', captchaToken: 'tok' } }]);
    cleanup();
    lines = [];
    await show(<EnquiriesScreen property={null} />, 'BROKER');
    expect(screen.queryByRole('link', { name: /Shops you asked/ })).toBeNull();
    cleanup();
    shops = 2;
    await show(<EnquiriesScreen property={null} />, 'BROKER');
    expect(screen.getByRole('link', { name: /Shops you asked \(2\)/ }).getAttribute('href')).toBe('/app/enquiries/asked');
  });

  it('the shops he asked: only that side, without tabs; empty = the way to the directory', async () => {
    lines = [toShop];
    await show(<EnquiriesScreen property={null} only="out" />, 'BUILDER');
    expect(asked).toContain('/enquiries?side=out&limit=20');
    expect(screen.queryByText('For my property')).toBeNull();
    expect(screen.getByRole('link', { name: /Soni Interiors/ }).getAttribute('href')).toBe('/app/enquiries/asked/e1');
    cleanup();
    lines = [];
    await show(<EnquiriesScreen property={null} only="out" />, 'BROKER');
    expect(screen.getByRole('link', { name: 'See the shops' }).getAttribute('href')).toBe('/directory?show=vendors');
  });

  it('one of them: his words, the shop and the stars; it is no customer to keep in his diary', async () => {
    one = toShop;
    await show(<EnquiryPage id="e1" />, 'BROKER');
    expect(screen.getByText('Kitchen, 90 sq ft')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'How was the shop?' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Keep|customers/ })).toBeNull();
    expect(screen.queryByLabelText('My note')).toBeNull();
  });
});
