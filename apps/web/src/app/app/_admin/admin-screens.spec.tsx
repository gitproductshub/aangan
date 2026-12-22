import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REFRESH_EVENT } from '../../../lib/live';
import { renderWithPrefs, replace } from '../../../test-utils';
import { type Member, MemberProvider } from '../member-context';
import { AdminOnly } from './AdminOnly';
import { ApprovalsScreen } from './ApprovalsScreen';
import { MembersScreen } from './MembersScreen';

const admin: Member = { id: 'a', fullName: 'Admin', email: 'a@example.com', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20 };
const summary = { total: 128, newThisWeek: 12, waiting: 0, flagged: 0, oldestWaitingAt: null, active: 97, held: 4, roles: { CUSTOMER: 54, BROKER: 38, BUILDER: 17, DEVELOPER: 9, VENDOR: 10 } };
const row = (id: string, more: object = {}) => ({
  id,
  fullName: `Ramesh ${id}`,
  role: 'BROKER',
  status: 'PENDING',
  city: 'Junagadh',
  createdAt: new Date().toISOString(),
  demoDaysLeft: null,
  emailVerified: true,
  phoneVerified: false,
  flags: [],
  rejected: false,
  demoDays: 7,
  emailMasked: 'ram•••@example.com',
  ...more,
});

type Call = { url: string; body: unknown };
/** `undefined` from `answer` = the numbers of the cards (summary). */
function serve(answer: (call: Call) => unknown): Call[] {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const call = { url: String(url).replace('/api/v1', ''), body: init?.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(call);
    return new Response(JSON.stringify(answer(call) ?? summary));
  });
  return calls;
}
const show = (ui: React.ReactElement, member = admin, locale: 'en' | 'hi' | 'gu' = 'en') =>
  renderWithPrefs(<MemberProvider value={member}>{ui}</MemberProvider>, { locale });

/** The table is for a wide screen, the cards for a phone (useMedia). */
function screenIs(kind: 'phone' | 'web'): void {
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: kind === 'web' && q.includes('min-width'), addEventListener: vi.fn(), removeEventListener: vi.fn() }));
}
const isSummary = (url: string) => url === '/admin/members/summary';

describe('Super Admin screens (Phase 2.1)', () => {
  beforeEach(() => {
    screenIs('phone');
    replace.mockClear();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('staff see "Coming soon" on Members, a broker goes Home; no admin request is made', () => {
    const calls = serve(() => ({}));
    show(<AdminOnly section="members"><MembersScreen /></AdminOnly>, { ...admin, role: 'STAFF' });
    expect(screen.getByText('Coming soon')).toBeTruthy();
    cleanup();
    show(<AdminOnly section="members"><MembersScreen /></AdminOnly>, { ...admin, role: 'BROKER' });
    expect(replace).toHaveBeenCalledWith('/app');
    expect(calls).toEqual([]);
  });

  it('members: half a phone number is not searched (a hint says so); the full one is, without +91', async () => {
    const calls = serve(({ url }) => (isSummary(url) ? undefined : { items: [row('1')], nextCursor: null, total: 1 }));
    show(<MembersScreen />);
    await screen.findByText('Ramesh 1');
    const lists = () => calls.filter((c) => !isSummary(c.url));
    const box = screen.getByLabelText('Search members');
    expect(screen.queryByText('For a phone, type all 10 digits.')).toBeNull();
    fireEvent.change(box, { target: { value: '98765' } });
    expect(screen.getByText('For a phone, type all 10 digits.')).toBeTruthy();
    await new Promise((r) => setTimeout(r, 450));
    expect(lists()).toHaveLength(1);
    fireEvent.change(box, { target: { value: '+91 98765 43210' } });
    await waitFor(() => expect(lists().at(-1)?.url).toBe('/admin/members?q=9876543210&limit=20'));
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'DEMO_EXPIRED' } });
    await waitFor(() => expect(lists().at(-1)?.url).toBe('/admin/members?status=DEMO_EXPIRED&q=9876543210&limit=20'));
    fireEvent.change(box, { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: '' } });
    await waitFor(() => expect(lists().at(-1)?.url).toBe('/admin/members?limit=20'));
  });

  it('phone line: only name, role, city and state; the orange strip only while someone waits', async () => {
    let now: object = summary;
    serve(({ url }) => (isSummary(url) ? now : { items: [row('1', { flags: ['DEVICE_USED_DEMO'] })], nextCursor: null, total: 1 }));
    show(<MembersScreen />);
    const card = await screen.findByRole('button', { name: /Ramesh 1/ });
    expect(card.textContent).toBe('R1Ramesh 1BrokerJunagadhWaiting');
    expect(screen.queryByRole('link', { name: 'Review approvals' })).toBeNull();
    now = { ...summary, waiting: 6, flagged: 2, oldestWaitingAt: new Date(Date.now() - 2.5 * 86_400_000).toISOString() };
    window.dispatchEvent(new Event(REFRESH_EVENT));
    const link = await screen.findByRole('link', { name: 'Review approvals' });
    expect(link.getAttribute('href')).toBe('/app/approvals');
    expect(screen.getByText('2 flagged · oldest 2 days')).toBeTruthy();
  });

  it('a tap on a card shows its members: other filters off, as many as the card says; Waiting opens Approvals', async () => {
    const calls = serve(({ url }) => (isSummary(url) ? undefined : { items: [row('1')], nextCursor: null, total: 1 }));
    show(<MembersScreen />);
    await screen.findByText('Ramesh 1');
    Element.prototype.scrollIntoView = vi.fn();
    const last = () => calls.filter((c) => !isSummary(c.url)).at(-1)?.url;
    fireEvent.click(screen.getByRole('button', { name: /^Broker/ , pressed: false }));
    await waitFor(() => expect(last()).toBe('/admin/members?role=BROKER&limit=20'));
    const card = (name: RegExp) => screen.getByRole('button', { name });
    fireEvent.click(card(/^Suspended \/ blocked/));
    await waitFor(() => expect(last()).toBe('/admin/members?status=HELD&limit=20'));
    expect(card(/^Suspended \/ blocked/).getAttribute('aria-pressed')).toBe('true');
    expect((screen.getByLabelText('Status') as HTMLSelectElement).selectedOptions[0]?.textContent).toBe('Suspended / blocked');
    fireEvent.click(card(/^Active/));
    await waitFor(() => expect(last()).toBe('/admin/members?status=ACTIVE&limit=20'));
    fireEvent.click(card(/^Total members/));
    await waitFor(() => expect(last()).toBe('/admin/members?limit=20'));
    expect(screen.getByRole('link', { name: /^Waiting approval/ }).getAttribute('href')).toBe('/app/approvals');
  });

  it('table: Action has View / Review and the round arrow to the full page, no more menu', async () => {
    screenIs('web');
    serve(({ url }) => (isSummary(url) ? undefined : { items: [row('1'), row('2', { status: 'ACTIVE' })], nextCursor: null, total: 2 }));
    show(<MembersScreen />);
    await screen.findByRole('button', { name: 'Review: Ramesh 1' });
    expect(screen.getByRole('button', { name: 'View: Ramesh 2' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Full details: Ramesh 2' }).getAttribute('href')).toBe('/app/members/2');
    expect(document.querySelector('[aria-haspopup=menu]')).toBeNull();
  });

  it('member card: Reject / Approve only for a waiting member; X changes nothing', async () => {
    const items = [row('1'), row('2', { status: 'ACTIVE' }), row('3', { rejected: true })];
    const calls = serve(({ url }) =>
      isSummary(url) ? undefined : url.includes('?') ? { items, nextCursor: null, total: 3 } : { ...items[Number(url.at(-1)) - 1], phone: '+919876543210', email: 'ramesh@example.com' },
    );
    show(<MembersScreen />);
    for (const [id, waiting] of [['1', true], ['2', false], ['3', false]] as const) {
      fireEvent.click(await screen.findByRole('button', { name: new RegExp(`Ramesh ${id}`) }));
      await screen.findByText('+91 98765 43210');
      expect(screen.queryAllByRole('button', { name: /^(Reject|Approve)$/ })).toHaveLength(waiting ? 2 : 0);
      expect(screen.getByRole('link', { name: 'Full details' }).getAttribute('href')).toBe(`/app/members/${id}`);
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
      expect(screen.queryByRole('dialog')).toBeNull();
    }
    expect(calls.every((c) => c.body === undefined)).toBe(true);
  });

  it('page numbers and records per page: right places are asked, a new number starts at page 1 and is saved', async () => {
    screenIs('web');
    const calls = serve(({ url }) => (isSummary(url) ? undefined : { items: [row('a'), row('z')], nextCursor: 'z', total: 440 }));
    show(<MembersScreen />);
    await screen.findByText('Ramesh a');
    const last = () => calls.filter((c) => c.url.startsWith('/admin/members?')).at(-1)?.url;
    const go = async (name: string, url: string) => {
      fireEvent.click(screen.getByRole('button', { name }));
      await waitFor(() => expect(last()).toBe(`/admin/members?limit=20${url}`));
      await waitFor(() => expect(screen.getByRole('button', { current: 'page' }).textContent).toBe(/\d+/.exec(name)?.[0] ?? expect.anything()));
      await new Promise((r) => setTimeout(r, 0));
    };
    await go('Page 3', '&cursor=z&skip=1');
    await go('Page 2', '&cursor=a&back=1&skip=0');
    await go('Page 22', '&end=1');
    await go('Page 21', '&cursor=a&back=1&skip=0');
    await go('Page 1', '');
    const rows = screen.getByLabelText('Records per page') as HTMLSelectElement;
    expect([...rows.options].map((o) => o.value)).toEqual(['10', '20', '50', '100']);
    await go('Page 3', '&cursor=z&skip=1');
    fireEvent.change(rows, { target: { value: '100' } });
    await waitFor(() => expect(last()).toBe('/admin/members?limit=100'));
    expect(calls.find((c) => c.url === '/account/rows-per-page')?.body).toEqual({ rows: 100 });
  });

  /** The queue as the server gives it: `check` = one group, both without it. */
  const queue = (rows: () => ReturnType<typeof row>[]) => (call: Call) => {
    if (call.url.endsWith('/approvals/summary')) return { total: rows().length, roles: summary.roles };
    if (call.url.endsWith('/approvals/approve')) return { approved: (call.body as { ids: string[] }).ids.length, skipped: 0 };
    const check = /check=(\w+)/.exec(call.url)?.[1];
    const items = rows().filter((m) => !check || (m.flags.length > 0) === (check === 'flagged'));
    return { items, nextCursor: null, total: items.length };
  };

  it('approvals on a computer: warnings as cards, the others in the table; a live event loads both again', async () => {
    screenIs('web');
    let rows = [row('1')];
    const calls = serve(queue(() => rows));
    show(<ApprovalsScreen />);
    await screen.findByText('Ramesh 1');
    expect(screen.queryByText('Check these first')).toBeNull();
    rows = [row('1'), row('2', { demoDays: null, flags: ['EMAIL_USED_DEMO', 'SOMETHING_NEW'] })];
    window.dispatchEvent(new Event(REFRESH_EVENT));
    const first = await screen.findByRole('region', { name: 'Check these first' });
    expect(first.textContent).toContain('This email already had a demo');
    expect(first.textContent).not.toContain('SOMETHING_NEW');
    expect(first.querySelector('[role=checkbox]')).toBeNull();
    // A role without a demo can only be opened.
    fireEvent.click(screen.getByRole('button', { name: 'Approve: Ramesh 2' }));
    expect(screen.queryByRole('button', { name: /day demo/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open without demo' }));
    await waitFor(() => expect(calls.some((c) => c.url === '/admin/members/2/approve' && (c.body as { as: string }).as === 'active')).toBe(true));
  });

  it('dates: 17/12/2026 in the table, the queue and the full page, the same in every language', async () => {
    screenIs('web');
    const createdAt = new Date(2026, 5, 7, 9, 5).toISOString();
    for (const lang of ['en', 'hi', 'gu'] as const) {
      serve(({ url }) => (isSummary(url) ? undefined : { items: [row('1', { createdAt })], nextCursor: null, total: 1 }));
      show(<MembersScreen />, admin, lang);
      await screen.findByText('07/06/2026');
      cleanup();
      serve(queue(() => [row('1', { createdAt })]));
      show(<ApprovalsScreen />, admin, lang);
      await screen.findByText('07/06/2026, 09:05');
      cleanup();
    }
  });

  it('approve selected on a computer: tick, some = "mixed", all, one question, only the ticked ones are sent', async () => {
    screenIs('web');
    const calls = serve(queue(() => [row('1'), row('2', { role: 'BUILDER', demoDays: 10 }), row('3')]));
    show(<ApprovalsScreen />);
    const send = (await screen.findByRole('button', { name: 'Approve selected' })) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    const all = screen.getByRole('checkbox', { name: 'Select all' });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select: Ramesh 1' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select: Ramesh 2' }));
    expect(all.getAttribute('aria-checked')).toBe('mixed');
    expect(screen.getByText('2 selected')).toBeTruthy();
    fireEvent.click(all);
    expect(all.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(all);
    expect(send.disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select: Ramesh 1' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select: Ramesh 2' }));
    fireEvent.click(send);
    expect(screen.getByRole('dialog', { name: 'Approve 2 members?' }).textContent).toContain('Each member gets the demo days of their role.');
    fireEvent.click(screen.getByRole('button', { name: 'Start demo' }));
    await waitFor(() => expect(calls.find((c) => c.url === '/admin/approvals/approve')?.body).toEqual({ ids: ['1', '2'], as: 'demo' }));
    await screen.findByText('2 approved');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('approvals on a phone: one list with the warning; Select gives tick boxes, none for a member with a warning', async () => {
    const calls = serve(queue(() => [row('1', { flags: ['DEVICE_USED_DEMO'] }), row('2'), row('3')]));
    show(<ApprovalsScreen />);
    const line = await screen.findByRole('button', { name: /Ramesh 1/ });
    expect(line.textContent).toBe('R1Ramesh 1BrokerJunagadhThis device already had a demo');
    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    expect(screen.queryByRole('checkbox', { name: /Ramesh 1/ })).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all ready' }));
    expect(screen.getByText('2 selected')).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: /Ramesh 3/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Approve selected' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start 7-day demo' }));
    await waitFor(() => expect(calls.find((c) => c.url === '/admin/approvals/approve')?.body).toEqual({ ids: ['2'], as: 'demo' }));
    await screen.findByRole('button', { name: 'Select' });
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'flagged' } });
    await waitFor(() => expect(calls.at(-1)?.url).toBe('/admin/approvals?check=flagged&limit=20'));
  });

  it('nobody waits: one friendly line, on both screens', async () => {
    for (const kind of ['phone', 'web'] as const) {
      screenIs(kind);
      serve(queue(() => []));
      show(<ApprovalsScreen />);
      await screen.findByText('No one is waiting');
      cleanup();
    }
  });

  it('reject: decided by someone else meanwhile = one clear line, the dialog stays', async () => {
    screenIs('web');
    serve(({ url }) => (url.includes('/reject') ? { refused: true, statusCode: 409, code: 'MEMBER_STATE_CHANGED' } : queue(() => [row('1')])({ url, body: undefined })));
    show(<ApprovalsScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Reject: Ramesh 1' }));
    const send = screen.getByRole('button', { name: 'Reject' }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Wrong details' } });
    fireEvent.click(send);
    await screen.findByText('Already changed. Check again.');
  });
});
