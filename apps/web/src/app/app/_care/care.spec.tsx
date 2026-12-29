import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../../../i18n/en';
import { renderWithPrefs } from '../../../test-utils';
import { type Member, MemberProvider } from '../member-context';
import { CareMember } from './CareMember';
import { CareScreen } from './CareScreen';
import type { CareHelp, CareMemberFull, Talk } from './care-types';

const { openAnew } = vi.hoisted(() => ({ openAnew: vi.fn() }));
vi.mock('../TestBar', () => ({ openAnew }));
// jsdom does not walk back in its history.
vi.mock('../../../lib/unfinished', async (load) => ({ ...(await load<typeof import('../../../lib/unfinished')>()), endUnfinished: () => Promise.resolve() }));
const t = en.care;
const at = '2026-12-29T06:00:00.000Z';
const staff: Member = { id: 's1', fullName: 'Meena Joshi', email: 'm@example.com', role: 'STAFF', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights: ['members.view'] };
const line = { id: 'm1', fullName: 'Kiran Joshi', role: 'VENDOR', status: 'ACTIVE', rejected: false, city: 'Junagadh', createdAt: at, demoDaysLeft: null, suspendedUntil: null, emailVerified: true, phoneVerified: true, flags: [], email: 'k•••@example.com', phone: '+91 98••••3210', business: 'Joshi Lights' } as const;
const place = { en: 'Zanzarda Road', hi: null, gu: null };
const listing = { id: 'l1', purpose: 'SELL', status: 'LIVE', type: null, bhk: 3, area: place, city: null, price: 4_500_000 } as const;
const full = { ...line, kinds: [], teamRole: null, rera: null, shopChecked: true, help: null, demoTotalDays: null, demoEndsAt: null, twoFactorOn: false, devicesLoggedIn: 2, lastSeenAt: at, mergedInto: null, listings: { total: 7, items: [listing, { ...listing, id: 'l2', status: 'SOLD' }] }, enquiries: { total: 1, items: [{ id: 'e1', listing: null, name: null, status: 'NEW', at }] }, tickets: null } as unknown as CareMemberFull;
let talks: Talk[];
let sent: { path: string; body: unknown }[];
let asked: string[];
let help: CareHelp | null;

const show = async (ui: React.ReactElement, member = staff, wide = true) => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: wide, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  renderWithPrefs(<MemberProvider value={member}>{ui}</MemberProvider>);
  await act(async () => {});
};
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
const tap = async (name: string | RegExp) => {
  fireEvent.click(button(name));
  await act(async () => {});
};

describe('members for support (Phase 9.5)', () => {
  beforeEach(() => {
    talks = [{ id: 'k1', kind: 'CALL', result: 'LATER', words: null, againOn: '2027-01-04', by: 'Ravi Vyas', at }];
    sent = [];
    asked = [];
    help = null;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const path = String(url).replace('/api/v1', '');
      if (init?.method === 'POST') sent.push({ path, body: init.body ? JSON.parse(String(init.body)) : undefined });
      else asked.push(path);
      if (init?.method === 'POST' && !path.endsWith('/number')) return new Response(null, { status: 204 });
      const answer = path.endsWith('/number') ? { phone: '+91 98765 43210' } : path.includes('/talks') ? { items: path.includes('cursor') ? [{ ...talks[0], id: 'k0', kind: 'NOTE', result: null, againOn: null, words: 'Older one' }] : talks, total: talks.length + (talks.length > 1 ? 1 : 0) } : path.startsWith('/care/members?') ? { items: [line], total: 1 } : { ...full, help };
      return new Response(JSON.stringify(answer));
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it.each([true, false])('the list: short phone, the shop, role and status asked from the server (computer: %s)', async (wide) => {
    await show(<CareScreen />, { ...staff, id: `s-${wide}` }, wide);
    expect(document.body.textContent).toContain('+91 98••••3210');
    expect(document.body.textContent).toContain('Joshi Lights');
    expect(screen.getByRole('link', { name: 'View: Kiran Joshi' }).getAttribute('href')).toBe('/app/members/m1');
    fireEvent.change(screen.getByLabelText(en.admin.role), { target: { value: 'BROKER' } });
    fireEvent.change(screen.getByLabelText(en.admin.status), { target: { value: 'SUSPENDED' } });
    await act(async () => {});
    expect(asked.at(-1)).toContain('role=BROKER&status=SUSPENDED');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '1042' } });
    await waitFor(() => expect(asked.at(-1)).toContain('q=1042'));
  });

  it('one member: "Show number", then a call; the card to write it down opens; result needed, day to call again', async () => {
    await show(<CareMember id="m1" />);
    expect(document.querySelector('a[href^="tel:"]')).toBeNull();
    await tap(en.staffPanel.showNumber);
    expect(sent).toEqual([{ path: '/care/members/m1/number', body: undefined }]);
    fireEvent.click(screen.getByRole('link', { name: en.enquiry.call }));
    await act(async () => {});
    const card = within(screen.getByRole('dialog'));
    expect(card.getByRole<HTMLButtonElement>('button', { name: t.save }).disabled).toBe(true);
    await tap(t.results.INTERESTED);
    await tap(t.againIn.d3);
    fireEvent.change(card.getByRole('textbox'), { target: { value: 'Wants a demo' } });
    await tap(t.save);
    expect(sent.at(-1)).toEqual({ path: '/care/members/m1/talks', body: { kind: 'CALL', result: 'INTERESTED', words: 'Wants a demo', again: 3 } });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('notes, older ones, properties with the way to the live one, no tickets without that right', async () => {
    talks = [...talks, { id: 'k2', kind: 'NOTE', result: null, words: 'Speaks Gujarati', againOn: null, by: 'Meena Joshi', at }];
    await show(<CareMember id="m1" />);
    expect(screen.getByText('Call again on 04/01/2027')).toBeTruthy();
    expect(screen.getByRole('heading', { name: `${t.listings} (7)` })).toBeTruthy();
    expect(document.querySelectorAll('a[href^="/property/"]')).toHaveLength(1);
    expect(screen.queryByRole('heading', { name: new RegExp(t.tickets) })).toBeNull();
    await tap(t.older);
    expect(screen.getByText('Older one')).toBeTruthy();
    await tap(t.addNote);
    const card = within(screen.getByRole('dialog'));
    fireEvent.change(card.getByRole('textbox'), { target: { value: 'Calls back in the evening' } });
    await tap(t.save);
    expect(sent.at(-1)).toEqual({ path: '/care/members/m1/talks', body: { kind: 'NOTE', words: 'Calls back in the evening' } });
  });

  it('help with the account (Phase 9.6): only the steps that are allowed; a reason always, days where they count; what is not theirs says why', async () => {
    const h = en.memberHelp;
    await show(<CareMember id="m1" />);
    expect(screen.queryByRole('heading', { name: h.title })).toBeNull();
    cleanup();
    help = { logOut: true, google: false, open: 'ADMIN', freeDays: 'GIVEN', suspend: true, openAgain: null, look: true, code: null };
    await show(<CareMember id="m1" />);
    const part = within(screen.getByRole('region', { name: h.title }));
    expect(part.getAllByRole('button').map((b) => b.textContent)).toEqual([h.look[0], h.logOut[0], h.suspend[0]]);
    expect(part.getByText(h.openAdmin)).toBeTruthy();
    expect(part.getByText(h.given)).toBeTruthy();
    const card = () => within(screen.getByRole('dialog'));
    const go = (name: string) => card().getByRole<HTMLButtonElement>('button', { name });
    const why = () => fireEvent.change(card().getByRole('textbox'), { target: { value: 'Asked on the phone' } });
    await tap(h.suspend[0]!);
    why();
    expect(go(h.suspend[0]!).disabled).toBe(true);
    fireEvent.click(go('7'));
    fireEvent.click(go(h.suspend[0]!));
    await act(async () => {});
    expect(sent.at(-1)).toEqual({ path: '/care/members/m1/suspend', body: { reason: 'Asked on the phone', days: 7 } });
    await tap(h.look[0]!);
    why();
    fireEvent.click(go(h.lookOpen));
    await act(async () => {});
    expect(sent.at(-1)).toEqual({ path: '/care/members/m1/look', body: { reason: 'Asked on the phone' } });
    expect(openAnew).toHaveBeenCalledWith('/app');
  });
});
