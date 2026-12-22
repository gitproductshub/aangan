import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REFRESH_EVENT } from '../../../lib/live';
import { renderWithPrefs, replace } from '../../../test-utils';
import { type Member, MemberProvider } from '../member-context';
import { AdminOnly } from './AdminOnly';
import { ApprovalsScreen } from './ApprovalsScreen';
import { MembersScreen } from './MembersScreen';

const admin: Member = { id: 'a', fullName: 'Admin', email: 'a@example.com', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null };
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
  ...more,
});

type Call = { url: string; body: unknown };
function serve(answer: (call: Call) => unknown): Call[] {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const call = { url: String(url).replace('/api/v1', ''), body: init?.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(call);
    return new Response(JSON.stringify(answer(call)));
  });
  return calls;
}
const show = (ui: React.ReactElement, member = admin) => renderWithPrefs(<MemberProvider value={member}>{ui}</MemberProvider>);

describe('Super Admin screens (Phase 2.1)', () => {
  beforeEach(() => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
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

  it('members: half a phone number is not searched; the full one is, without +91', async () => {
    const calls = serve(() => ({ items: [row('1')], nextCursor: null, total: 1 }));
    show(<MembersScreen />);
    await screen.findByText('Ramesh 1');
    const box = screen.getByLabelText('Search members');
    fireEvent.change(box, { target: { value: '98765' } });
    await new Promise((r) => setTimeout(r, 450));
    expect(calls).toHaveLength(1);
    fireEvent.change(box, { target: { value: '+91 98765 43210' } });
    await waitFor(() => expect(calls.at(-1)?.url).toBe('/admin/members?q=9876543210'));
    fireEvent.click(screen.getByRole('button', { name: 'Demo ended' }));
    await waitFor(() => expect(calls.at(-1)?.url).toBe('/admin/members?status=DEMO_EXPIRED&q=9876543210'));
  });

  it('approvals: the live event loads the list again; a role without a demo can only be opened', async () => {
    let items = [row('1')];
    const calls = serve(() => ({ items, nextCursor: null, total: items.length }));
    show(<ApprovalsScreen />);
    await screen.findByText('Ramesh 1');
    items = [row('1'), row('2', { demoDays: null, flags: ['EMAIL_USED_DEMO', 'SOMETHING_NEW'] })];
    window.dispatchEvent(new Event(REFRESH_EVENT));
    await screen.findByText('Ramesh 2');
    expect(screen.getByText('This email already had a demo')).toBeTruthy();
    expect(screen.queryByText('SOMETHING_NEW')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Approve: Ramesh 2' }));
    expect(screen.queryByRole('button', { name: /day demo/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open without demo' }));
    await waitFor(() => expect(calls.some((c) => c.url === '/admin/members/2/approve' && (c.body as { as: string }).as === 'active')).toBe(true));
  });

  it('reject: decided by someone else meanwhile = one clear line, the dialog stays', async () => {
    serve(({ url }) => (url.includes('/reject') ? { refused: true, statusCode: 409, code: 'MEMBER_STATE_CHANGED' } : { items: [row('1')], nextCursor: null, total: 1 }));
    show(<ApprovalsScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Reject: Ramesh 1' }));
    const send = screen.getByRole('button', { name: 'Reject' }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Wrong details' } });
    fireEvent.click(send);
    await screen.findByText('Already changed. Check again.');
  });
});
