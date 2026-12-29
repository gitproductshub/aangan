import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../../../i18n/en';
import { push, renderWithPrefs } from '../../../test-utils';
import { type Member, MemberProvider } from '../member-context';
import { AddTicket } from './AddTicket';
import { TeamTicketPage } from './TeamTicketPage';
import type { TeamTicket } from './ticket-types';
import { TicketsScreen } from './TicketsScreen';

// jsdom does not walk back in its history.
vi.mock('../../../lib/unfinished', async (load) => ({ ...(await load<typeof import('../../../lib/unfinished')>()), endUnfinished: () => Promise.resolve() }));
const t = en.tickets;
const at = '2026-12-29T06:00:00.000Z';
const staff: Member = { id: 's1', fullName: 'Meena Joshi', email: 'm@example.com', role: 'STAFF', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights: ['tickets.work'] };
const kiran = { id: 'm1', name: 'Kiran Joshi', role: 'VENDOR', city: 'Junagadh' } as const;
const head = { id: 't1', number: 1001, category: 'LISTING', priority: 'URGENT', status: 'NEW', source: 'APP', member: kiran, contact: null, at, askedAt: at, dueAt: '2026-01-01T06:00:00.000Z' } as const;
const word = { id: 'w1', mine: false, internal: false, by: null, words: 'The photos do not come up', event: null, detail: null, files: [], at };
const full: TeamTicket = { ...head, assigned: null, phone: '+91 98••••3210', email: 'k•••@example.com', gone: false, screen: '/app/shop', listing: null, errorCode: 'ab12', device: 'Chrome, phone', appVersion: 'abc', stars: null, closesAt: null, others: 2, list: [word], lead: false };
let ticket: TeamTicket;
let sent: { path: string; body: unknown }[];
let asked: string[];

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

describe('the inbox of support (Phase 9.3)', () => {
  beforeEach(() => {
    ticket = full;
    sent = [];
    asked = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const path = String(url).replace('/api/v1', '');
      if (init?.method === 'POST') sent.push({ path, body: init.body ? JSON.parse(String(init.body)) : undefined });
      else asked.push(path);
      const answer = path === '/tickets/numbers' ? { free: 3, mine: 1, all: 4, urgent: 1, late: 1, seesAll: false }
        : path.startsWith('/tickets?') ? { items: [{ ...head, words: 'The photos do not come up', assigned: null }], total: 1 }
        : path === '/tickets/replies' ? [{ id: 'r1', category: null, name: { en: 'We look', hi: 'देखते हैं', gu: 'જોઈએ' }, words: { en: 'We look into it.', hi: 'हम देख रहे हैं।', gu: 'અમે જોઈએ છીએ.' } }]
        : path === '/tickets/people' ? [{ id: 's1', name: 'Meena Joshi', role: 'support', waiting: 1 }, { id: 's2', name: 'Ravi Vyas', role: null, waiting: 0 }]
        : path.startsWith('/tickets/person') ? { member: path.includes('9876543210') ? kiran : null }
        : path.endsWith('/number') ? { phone: '+91 98765 43210' }
        : path.endsWith('/answer') || path.endsWith('/note') ? { messageId: 'x' }
        : path === '/tickets' ? { id: 't9', number: 1009 }
        : path.startsWith('/tickets/') ? ticket : {};
      return new Response(JSON.stringify(answer));
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it.each([true, false])('the list: tabs with numbers, late and urgent, filters ask the server (computer: %s)', async (wide) => {
    await show(<TicketsScreen />, staff, wide);
    expect(button('To take3')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^All open/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'View: Kiran Joshi' }).getAttribute('href')).toBe('/app/tickets/t1');
    expect(document.body.textContent).toContain('01/01/2026, 6:00\u00a0AM');
    await tap('Late');
    fireEvent.change(screen.getByLabelText(t.kind), { target: { value: 'LISTING' } });
    await act(async () => {});
    expect(asked.at(-1)).toContain('/tickets?view=FREE&category=LISTING&late=1&limit=20');
    await tap('Done');
    expect(asked.at(-1)).toContain('view=DONE&category=LISTING&limit');
    fireEvent.change(screen.getByLabelText(t.kind), { target: { value: '' } });
    await tap('To take3');
  });

  it('"Ticket" of the Plus opens the list with its card', async () => {
    await show(<TicketsScreen add />);
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('the number is short until it is asked for; then Call and WhatsApp', async () => {
    await show(<TeamTicketPage id="t1" />);
    expect(document.body.textContent).not.toContain('98765');
    await tap('Show number');
    expect(sent).toEqual([{ path: '/tickets/t1/number', body: undefined }]);
    expect(document.querySelector('a[href^="https://wa.me/919876543210?text="]')).toBeTruthy();
    // The page of the member itself: only Super Admin for now.
    expect(screen.queryByRole('link', { name: t.member })).toBeNull();
  });

  it('answers with a ready reply in the chosen language, and says what comes after', async () => {
    await show(<TeamTicketPage id="t1" />);
    expect(button(t.send).disabled).toBe(true);
    await tap('हिं');
    fireEvent.change(screen.getByLabelText(t.ready), { target: { value: 'r1' } });
    expect(screen.getByLabelText<HTMLTextAreaElement>(t.answer, { selector: 'textarea' }).value).toBe('हम देख रहे हैं।');
    await tap(t.afters.SOLVED);
    await tap(t.send);
    expect(sent).toEqual([{ path: '/tickets/t1/answer', body: { words: 'हम देख रहे हैं।', after: 'SOLVED' } }]);
  });

  it('a note goes only to the team, and looks different in the talk', async () => {
    ticket = { ...full, list: [word, { ...word, id: 'w2', by: 'Ravi Vyas', internal: true, words: 'Ask for the second address' }, { ...word, id: 'w3', by: 'Ravi Vyas', words: null, event: 'PRIORITY', detail: 'URGENT', internal: true }] };
    await show(<TeamTicketPage id="t1" />);
    expect(within(screen.getByText('Ask for the second address').closest('li')!).getByText(t.team)).toBeTruthy();
    expect(screen.getByText(/^Now: Urgent/)).toBeTruthy();
    await tap(t.note);
    fireEvent.change(screen.getByLabelText(t.note, { selector: 'textarea' }), { target: { value: 'He called twice' } });
    await tap(t.keep);
    expect(sent).toEqual([{ path: '/tickets/t1/note', body: { words: 'He called twice' } }]);
  });

  it('without an account only a note is possible', async () => {
    ticket = { ...full, member: null, contact: 'Ramesh', others: 0 };
    await show(<TeamTicketPage id="t1" />);
    expect(screen.queryByRole('button', { name: t.send })).toBeNull();
    expect(screen.getByText(t.noAccountSub)).toBeTruthy();
  });

  it('takes a free one and gives it back; a lead gives it to anybody', async () => {
    await show(<TeamTicketPage id="t1" />);
    await tap(t.take);
    expect(sent).toEqual([{ path: '/tickets/t1/assign', body: { to: 's1' } }]);
    cleanup();
    ticket = { ...full, assigned: { id: 's1', name: 'Meena Joshi' } };
    await show(<TeamTicketPage id="t1" />);
    await tap(t.giveBack);
    expect(sent.at(-1)).toEqual({ path: '/tickets/t1/assign', body: { to: null } });
    cleanup();
    ticket = { ...ticket, lead: true };
    await show(<TeamTicketPage id="t1" />);
    fireEvent.change(screen.getByLabelText(t.has), { target: { value: 's2' } });
    await act(async () => {});
    expect(sent.at(-1)).toEqual({ path: '/tickets/t1/assign', body: { to: 's2' } });
    fireEvent.change(screen.getByLabelText(t.status), { target: { value: 'SOLVED' } });
    await act(async () => {});
    expect(sent.at(-1)).toEqual({ path: '/tickets/t1/change', body: { status: 'SOLVED' } });
  });

  it('a call is written down: the account is found by the number, else the name is asked', async () => {
    const onClose = vi.fn();
    await show(<AddTicket onClose={onClose} />);
    const wait = () => act(async () => new Promise((done) => setTimeout(done, 350)));
    fireEvent.change(screen.getByLabelText(new RegExp(t.phoneOf)), { target: { value: '9812345678' } });
    await wait();
    expect(screen.getByLabelText(new RegExp(`^${t.name}`))).toBeTruthy();
    fireEvent.change(screen.getByLabelText(new RegExp(t.phoneOf)), { target: { value: '9876543210' } });
    await wait();
    expect(screen.getByText('Kiran Joshi')).toBeTruthy();
    await tap(en.support.kinds.LISTING);
    expect(button(t.save).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(t.words), { target: { value: 'Cannot change the price' } });
    await tap(t.save);
    expect(sent).toEqual([{ path: '/tickets', body: { source: 'CALL', category: 'LISTING', priority: 'NORMAL', words: 'Cannot change the price', phone: '9876543210' } }]);
    await waitFor(() => expect(push).toHaveBeenCalledWith('/app/tickets/t9'));
    expect(onClose).toHaveBeenCalled();
  });
});
