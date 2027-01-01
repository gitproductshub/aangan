import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dateText } from '../../../lib/date';
import { REFRESH_EVENT } from '../../../lib/live';
import { renderWithPrefs, replace } from '../../../test-utils';
import { type Member, MemberProvider } from '../member-context';
import { ActionDialog } from './ActionDialog';
import { AdminOnly } from './AdminOnly';
import { ApprovalsScreen } from './ApprovalsScreen';
import { MemberScreen } from './MemberScreen';
import type { MemberRow } from './member-types';
import { MembersScreen } from './MembersScreen';
import { TogetherDialog } from './TogetherDialog';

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
  email: 'ramesh@example.com',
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
const NO_START = { from: '', view: { role: null, status: null, city: null } };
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
    show(<AdminOnly section="members"><MembersScreen start={NO_START} /></AdminOnly>, { ...admin, role: 'STAFF' });
    expect(screen.getByText('Coming soon')).toBeTruthy();
    cleanup();
    show(<AdminOnly section="members"><MembersScreen start={NO_START} /></AdminOnly>, { ...admin, role: 'BROKER' });
    expect(replace).toHaveBeenCalledWith('/app');
    expect(calls).toEqual([]);
  });

  it('members: half a phone number is not searched (a hint says so); the full one is, without +91', async () => {
    const calls = serve(({ url }) => (isSummary(url) ? undefined : { items: [row('1')], nextCursor: null, total: 1 }));
    show(<MembersScreen start={NO_START} />);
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
    show(<MembersScreen start={NO_START} />);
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
    show(<MembersScreen start={NO_START} />);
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
    show(<MembersScreen start={NO_START} />);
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
    show(<MembersScreen start={NO_START} />);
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
    show(<MembersScreen start={NO_START} />);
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
      show(<MembersScreen start={NO_START} />, admin, lang);
      await screen.findByText('07/06/2026');
      cleanup();
      serve(queue(() => [row('1', { createdAt })]));
      show(<ApprovalsScreen />, admin, lang);
      await screen.findByText('07/06/2026, 9:05 AM');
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

  it('Members > Select: tick boxes (none for a closed account), one action for all, only the ticked ones are sent', async () => {
    const rows = [row('1'), row('2', { status: 'ACTIVE' }), row('3', { status: 'CLOSED' })];
    for (const kind of ['phone', 'web'] as const) {
      screenIs(kind);
      const calls = serve(({ url }) =>
        url === '/admin/members/together' ? { done: 1, skipped: 1 } : isSummary(url) ? undefined : { items: rows, nextCursor: null, total: 3 },
      );
      show(<MembersScreen start={NO_START} />);
      fireEvent.click(await screen.findByRole('button', { name: 'Select' }));
      // "Select all" and the two that can change.
      expect(screen.getAllByRole('checkbox')).toHaveLength(3);
      const choose = screen.getByRole('button', { name: 'Choose action' }) as HTMLButtonElement;
      expect(choose.disabled).toBe(true);
      fireEvent.click(screen.getByRole('checkbox', { name: 'Select all' }));
      expect(screen.getByText('2 selected')).toBeTruthy();
      fireEvent.click(choose);
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Block (2)' }));
      const dialog = screen.getByRole('dialog', { name: 'Block 2 members?' });
      fireEvent.change(within(dialog).getByLabelText('Reason'), { target: { value: 'Fake papers' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Block' }));
      expect(await screen.findByText('Blocked: 1 · 1 already changed')).toBeTruthy();
      expect(calls.find((c) => c.url === '/admin/members/together')?.body).toEqual({ ids: ['1', '2'], action: 'block', reason: 'Fake papers' });
      // Ticking is over; the list is as before.
      await waitFor(() => expect(screen.queryAllByRole('checkbox')).toHaveLength(0));
      cleanup();
    }
  });

  it('Members > Select: "Reject" only when someone waits, and it counts only them', async () => {
    serve(({ url }) => (isSummary(url) ? undefined : { items: [row('1'), row('2', { status: 'ACTIVE' })], nextCursor: null, total: 2 }));
    show(<MembersScreen start={NO_START} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Select' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Ramesh 2/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Choose action' }));
    expect(within(screen.getByRole('dialog')).queryByRole('button', { name: /Reject/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Ramesh 1/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Choose action' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reject (1)' }));
    expect(screen.getByRole('dialog', { name: 'Reject Ramesh 1?' })).toBeTruthy();
    expect(screen.getByText('Only members who are waiting for approval change.')).toBeTruthy();
  });

  const detail = (more: object = {}) => ({
    ...row('1', { status: 'ACTIVE' }),
    email: 'new@example.com',
    phone: null,
    kinds: [], plan: null, demoTotalDays: null,
    demoEndsAt: null,
    twoFactorOn: true,
    devicesLoggedIn: 2,
    devices: [
      { id: 'd1', kind: 'PHONE', label: 'Chrome on Android', lastSeenAt: new Date().toISOString() },
      { id: 'd2', kind: 'COMPUTER', label: '', lastSeenAt: new Date().toISOString() },
    ],
    lastSeenAt: null,
    oldEmails: [{ changeId: 'c1', email: 'old@example.com', changedAt: '2026-12-17T10:00:00.000Z' }],
    mergedInto: null,
    closed: null,
    rera: { verified: null, waiting: null },
    history: [],
    ...more,
  });

  it('member page: log out one device or all without a reason; a big tool asks the reason, then the code', async () => {
    let fresh = false;
    const calls = serve(({ url }) => {
      if (url.endsWith('/2fa/confirm')) fresh = true;
      if (url.endsWith('/2fa-reset') && !fresh) return { refused: true, statusCode: 403, code: 'TWO_FACTOR_REQUIRED' };
      return url === '/admin/members/1' ? detail() : {};
    });
    show(<MemberScreen id="1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Log out: Chrome on Android' }));
    expect(screen.getByText('Only this device: Chrome on Android.')).toBeTruthy();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Log out' }));
    await waitFor(() => expect(calls.find((c) => c.url === '/admin/members/1/logout')?.body).toEqual({ deviceId: 'd1' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Log out all devices' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Log out' }));
    await waitFor(() => expect(calls.filter((c) => c.url === '/admin/members/1/logout').at(-1)?.body).toEqual({}));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'Reset two-step login' }));
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Phone is lost' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    fireEvent.change(await screen.findByLabelText('6-digit code'), { target: { value: '123456' } });
    expect((await screen.findByText(/: Two-step login reset/)).parentElement?.textContent).toBe('Ramesh 1: Two-step login reset');
    expect(calls.filter((c) => c.url.endsWith('/2fa-reset')).map((c) => c.body)).toEqual([{ reason: 'Phone is lost' }, { reason: 'Phone is lost' }]);
  });

  it('member page: old email with its date, give back / free; merge finds only another open account of the role', async () => {
    const calls = serve(({ url }) =>
      url === '/admin/members/1'
        ? detail()
        : url.startsWith('/admin/members?')
          ? { items: [row('1', { status: 'ACTIVE' }), row('7', { status: 'DEMO' }), row('8', { status: 'CLOSED' })], nextCursor: null, total: 3 }
          : url.endsWith('/merge') && calls.filter((c) => c.url.endsWith('/merge')).length === 1
            ? { refused: true, statusCode: 409, code: 'MERGE_OTHER_ACTIVE' }
            : {},
    );
    show(<MemberScreen id="1" />);
    expect(await screen.findByText('Changed on 17/12/2026')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Give back: old@example.com' }));
    expect(screen.getByText('old@example.com becomes the login email again. Every device is logged out.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Someone changed it' } });
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Give back' }));
    await waitFor(() => expect(calls.some((c) => c.url === '/admin/members/1/old-emails/c1/give-back')).toBe(true));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'Find the other account' }));
    fireEvent.change(screen.getByLabelText('Search members'), { target: { value: 'Ramesh' } });
    const dialog = screen.getByRole('dialog');
    fireEvent.click(await within(dialog).findByRole('button', { name: /Ramesh 7/ }));
    expect(calls.find((c) => c.url.startsWith('/admin/members?'))?.url).toBe('/admin/members?role=BROKER&q=Ramesh&limit=10');
    expect(within(dialog).queryByRole('button', { name: /Ramesh [18]/ })).toBeNull();
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Same person' } });
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close account' }));
    expect((await screen.findByRole('alert')).textContent).toBe('That one is active. Keep it.');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close account' }));
    expect((await screen.findByText(/: Duplicate account closed/)).parentElement?.textContent).toBe('Ramesh 1: Duplicate account closed');
    expect(calls.find((c) => c.url.endsWith('/merge'))?.body).toEqual({ otherId: '7', reason: 'Same person' });
  });

  it('member page: a merged, closed account says where it went and has no tools left', async () => {
    serve(() => detail({ status: 'CLOSED', twoFactorOn: false, devices: [], oldEmails: [], mergedInto: { id: '9', fullName: 'Ramesh Main' }, closed: { at: '2026-12-20T05:00:00.000Z', until: '2027-01-19T05:00:00.000Z', by: 'DOUBLE', gone: null } }));
    show(<MemberScreen id="1" />);
    expect((await screen.findByRole('link', { name: 'Ramesh Main' })).getAttribute('href')).toBe('/app/members/9');
    for (const name of ['Logged in on', 'Old emails', 'Duplicate account', 'Account control']) expect(screen.queryByRole('region', { name })).toBeNull();
  });

  it('Suspend: nothing chosen = off; 7 days, another number, or until opened; the date shows at once', async () => {
    const until = (n: number) => `Until ${dateText(new Date(Date.now() + n * 86_400_000).toISOString())}, then it opens by itself.`;
    const calls = serve(() => ({}));
    const onDone = vi.fn();
    show(<ActionDialog action="suspend" member={{ id: 'm', fullName: 'Ramesh', demoDays: null }} onClose={() => undefined} onDone={onDone} />);
    const send = screen.getByRole<HTMLButtonElement>('button', { name: 'Suspend' });
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Checking papers' } });
    expect(send.disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '7 days' }));
    expect(screen.getByText(until(7))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Other days' }));
    expect(send.disabled).toBe(true);
    const number = screen.getByLabelText<HTMLInputElement>('Number of days');
    fireEvent.change(number, { target: { value: '0' } });
    fireEvent.blur(number);
    expect(screen.getByRole('alert').textContent).toBe('Type 1 to 365 days.');
    fireEvent.change(number, { target: { value: '12 x' } });
    expect(number.value).toBe('12');
    expect(screen.getByText(until(12))).toBeTruthy();
    fireEvent.click(send);
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'Until I open it' }));
    expect(screen.queryByLabelText('Number of days')).toBeNull();
    fireEvent.click(send);
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls.map((c) => c.body)).toEqual([{ reason: 'Checking papers', days: 12 }, { reason: 'Checking papers' }]);
  });

  it('Choose action: each button says how many it changes, and is not there when it fits nobody', async () => {
    const calls = serve(() => ({ done: 2, skipped: 0 }));
    const some = [row('1', { status: 'ACTIVE' }), row('2', { status: 'DEMO' }), row('3', { status: 'ACTIVE' }), row('4', { status: 'SUSPENDED' }), row('5', { status: 'BLOCKED' })];
    const buttons = () => screen.getAllByRole('button').map((b) => b.textContent).filter(Boolean);
    const open = (members: unknown) => show(<TogetherDialog members={members as MemberRow[]} onClose={() => undefined} onDone={() => undefined} />);
    open(some.filter((m) => m.status === 'SUSPENDED'));
    expect(buttons()).toEqual(['Block (1)', 'Open again (1)']);
    cleanup();
    open([row('6')]);
    expect(buttons()).toEqual(['Reject (1)', 'Suspend (1)', 'Block (1)']);
    cleanup();
    open(some);
    expect(buttons()).toEqual(['Suspend (3)', 'Block (4)', 'Open again (2)']);
    fireEvent.click(screen.getByRole('button', { name: 'Open again (2)' }));
    expect(screen.getByRole('dialog', { name: 'Open 2 members again?' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Papers are fine' } });
    fireEvent.click(screen.getByRole('button', { name: 'Open again' }));
    await waitFor(() => expect(calls[0]?.body).toEqual({ ids: ['4', '5'], action: 'restore', reason: 'Papers are fine' }));
  });
});
