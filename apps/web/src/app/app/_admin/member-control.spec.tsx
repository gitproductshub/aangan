import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en } from '../../../i18n/en';
import { gu } from '../../../i18n/gu';
import { dateText } from '../../../lib/date';
import { dataPage } from '../../../lib/my-data';
import { renderWithPrefs } from '../../../test-utils';
import { type Member, MemberProvider } from '../member-context';
import { DeletionsScreen } from './DeletionsScreen';
import { AddMember } from './MemberForm';
import { MemberHand } from './MemberHand';
import type { MemberDetail } from './member-types';

const DAY = 86_400_000;
const inDays = (n: number) => new Date(Date.now() + n * DAY).toISOString();
const admin: Member = { id: 'a', fullName: 'Admin', email: 'a@example.com', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20 };
const person = { id: 'm1', fullName: 'Ramesh Patel', role: 'BROKER', city: 'Junagadh', email: 'ramesh@example.com' };
const member = (more: object = {}) => ({ ...person, phone: '+919876543210', status: 'ACTIVE', closed: null, ...more }) as unknown as MemberDetail;

type Call = { url: string; body: unknown };
function serve(answer: (call: Call) => unknown): Call[] {
  const calls: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const call = { url: String(url).replace('/api/v1', ''), body: init?.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(call);
    return new Response(JSON.stringify(answer(call) ?? {}));
  });
  return calls;
}
const show = (ui: React.ReactElement) => renderWithPrefs(<MemberProvider value={admin}>{ui}</MemberProvider>);
const dialog = () => within(screen.getByRole('dialog'));
const type = (label: string | RegExp, value: string) => fireEvent.change(dialog().getByLabelText(label), { target: { value } });

describe("Super Admin's own hand on an account (Phase 10.7)", () => {
  beforeEach(() => {
    window.matchMedia = vi.fn().mockImplementation(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('add a member: demo or active is asked for a business role only; off until everything is right', async () => {
    const calls = serve(() => ({ id: 'new', mailed: true }));
    const onDone = vi.fn();
    show(<AddMember onClose={vi.fn()} onDone={onDone} />);
    const add = dialog().getByRole<HTMLButtonElement>('button', { name: 'Add member' });
    type('Role', 'BROKER');
    type('Full name', 'Hansa Vyas');
    type('Mobile number', '9876543210');
    type(/^Email/, 'hansa@example.com');
    type('City', 'Junagadh');
    expect(add.disabled).toBe(true);
    fireEvent.click(dialog().getByRole('radio', { name: /^Demo/ }));
    expect(add.disabled).toBe(false);
    type('Role', 'CUSTOMER');
    expect(dialog().queryByRole('radiogroup')).toBeNull();
    fireEvent.click(add);
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(calls[0]).toEqual({ url: '/admin/members', body: { role: 'CUSTOMER', as: 'active', fullName: 'Hansa Vyas', phone: '9876543210', email: 'hansa@example.com', city: 'Junagadh' } });
  });

  it('edit: nothing changed = off; what the server refuses is said in words', async () => {
    const calls = serve(() => ({ refused: true, statusCode: 409, code: 'EMAIL_TAKEN' }));
    show(<MemberHand member={member()} onDone={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit details' }));
    type('Reason', 'Wrong spelling');
    const save = dialog().getByRole<HTMLButtonElement>('button', { name: 'Save' });
    expect(save.disabled).toBe(true);
    type(/^Email/, 'other@example.com');
    fireEvent.click(save);
    expect((await screen.findByRole('alert')).textContent).toBe('This email has an account already.');
    expect(calls[0]).toEqual({ url: '/admin/members/m1/edit', body: { fullName: 'Ramesh Patel', phone: '9876543210', email: 'other@example.com', city: 'Junagadh', reason: 'Wrong spelling' } });
  });

  it('a closed account: open again while the 30 days run, delete after them, nothing when it is gone', () => {
    serve(() => ({}));
    const closed = (until: string, gone: string | null = null) => member({ status: 'CLOSED', closed: { at: inDays(-3), until, by: 'MEMBER', gone } });
    show(<MemberHand member={closed(inDays(27))} onDone={vi.fn()} />);
    expect(screen.getByText('By the member')).toBeTruthy();
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Open again']);
    cleanup();
    show(<MemberHand member={closed(inDays(-1))} onDone={vi.fn()} />);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Delete for good']);
    cleanup();
    show(<MemberHand member={closed(inDays(-1), inDays(0))} onDone={vi.fn()} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText(/^Deleted for good on /)).toBeTruthy();
  });

  it('Deleted accounts and data: the numbers at the tabs; each list has its own step', async () => {
    const calls = serve(({ url }) => {
      if (url.endsWith('/numbers')) return { back: 1, over: 0, data: 1, listings: 1 };
      if (url.includes('tab=back')) return { items: [{ ...person, closedAt: inDays(-3), until: inDays(26.5), by: 'AANGAN' }], total: 1 };
      if (url.includes('/deletions/data?')) return { items: [{ id: 'r1', at: inDays(0), member: person }], total: 1 };
      if (url.includes('/deletions/listings')) return { items: [{ id: 'l1', title: 'House in Joshipura', owner: person, at: inDays(-31), until: inDays(-1), over: true }], total: 1 };
      return url.includes('tab=over') ? { items: [], total: 0 } : { mailed: true };
    });
    show(<DeletionsScreen start="back" />);
    expect(await screen.findByText('27 days left')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Data copies (1)' }));
    expect(await screen.findByText('Waiting')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'View: Ramesh Patel' }));
    fireEvent.click(dialog().getByRole('button', { name: 'Make ready' }));
    expect(dialog().queryByLabelText('Reason')).toBeNull();
    fireEvent.click(dialog().getByRole('button', { name: 'Make ready' }));
    expect(await screen.findByText(/Ready, email sent/)).toBeTruthy();
    expect(calls.some((c) => c.url === '/admin/deletions/data/r1/ready')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Properties (1)' }));
    fireEvent.click(await screen.findByRole('button', { name: 'View: House in Joshipura' }));
    expect(dialog().getAllByText('The 30 days are over')).toBeTruthy();
    expect(dialog().getByRole('button', { name: 'Delete for good' })).toBeTruthy();
    fireEvent.click(dialog().getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('button', { name: '30 days over' }));
    expect(await screen.findByText('Nothing to delete')).toBeTruthy();
  });

  it('the copy of the data: one page in his language, dates as everywhere, nothing in it can run', () => {
    const data = { sections: [{ what: 'account', rows: [{ name: '<script>alert(1)</script>', role: 'BROKER', since: '2026-12-17T10:00:00.000Z', phone: null }] }, { what: 'properties', rows: [{ status: 'DEMO_EXPIRED', price: 4500000 }] }] };
    const page = dataPage(en, data, 'en', new Date('2026-12-30T06:00:00.000Z'));
    expect(page).toContain('&lt;script&gt;');
    expect(page).not.toContain('<script');
    for (const text of ['<td>Broker</td>', `<td>${dateText('2026-12-17T10:00:00.000Z')}</td>`, 'Made on 30/12/2026', '<td>Demo expired</td>', '<td>45,00,000</td>']) expect(page).toContain(text);
    expect(page).not.toContain('Phone');
    expect(dataPage(gu, data, 'gu', new Date())).toContain('<h2>ખાતું (1)</h2>');
  });
});
