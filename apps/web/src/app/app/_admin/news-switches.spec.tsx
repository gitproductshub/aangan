import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { en } from '../../../i18n/en';
import { api } from '../../../lib/api';
import { renderWithPrefs } from '../../../test-utils';
import { MemberProvider } from '../member-context';
import { NewsSwitches } from './NewsSwitches';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/app/settings/news' }));
const mocked = vi.mocked(api);
const t = en.newsSwitch;
const VIEW = {
  kinds: [
    { kind: 'ACCOUNT.ACTIVE', group: 'ACCOUNT', title: 'Your account is open', text: 'Welcome.' },
    { kind: 'ACCOUNT.BADGE', group: 'ACCOUNT', title: 'You have the badge', text: 'Everybody sees it.' },
    { kind: 'WORK.TICKET', group: 'WORK', title: 'A new ticket', text: 'It waits.' },
  ],
  off: ['WORK.TICKET'],
  defaults: [],
};
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
const show = async () => {
  renderWithPrefs(<MemberProvider value={{ role: 'SUPER_ADMIN', status: 'ACTIVE' } as never}><NewsSwitches /></MemberProvider>, { locale: 'en' });
  await act(async () => {});
};

beforeEach(() => {
  mocked.mockReset();
  mocked.mockImplementation((path) => Promise.resolve({ ok: true, data: path.startsWith('/admin/news?') ? structuredClone(VIEW) : undefined } as never));
});
afterEach(cleanup);

it('one subject after the other, how many are off, and nothing is sent before Save with a reason', async () => {
  await show();
  expect(button(/Work of Aangan/).textContent).toContain('1 of 1 off');
  expect(button(t.save).disabled).toBe(true);
  fireEvent.click(screen.getByRole('switch', { name: 'You have the badge' }));
  expect(button(/^Account/).textContent).toContain('1 of 2 off');
  expect(screen.getByText('Not saved yet: 1')).toBeTruthy();
  fireEvent.click(button(/Work of Aangan/));
  fireEvent.click(screen.getByRole('switch', { name: 'A new ticket' }));
  expect(screen.getByText('Not saved yet: 2')).toBeTruthy();
  fireEvent.click(button(t.save));
  const card = within(screen.getByRole('dialog'));
  const save = card.getByRole<HTMLButtonElement>('button', { name: t.save });
  expect(save.disabled).toBe(true);
  fireEvent.change(card.getByRole('textbox'), { target: { value: 'Too many messages' } });
  await act(async () => fireEvent.click(save));
  expect(mocked).toHaveBeenLastCalledWith('/admin/news', { method: 'POST', body: { off: ['ACCOUNT.BADGE'], reason: 'Too many messages' } });
  expect(button(t.save).disabled).toBe(true);
});

it('back to how Aangan came, with a reason too; put back by hand = nothing to save', async () => {
  await show();
  const badge = () => screen.getByRole('switch', { name: 'You have the badge' });
  fireEvent.click(badge());
  fireEvent.click(badge());
  expect(button(t.save).disabled).toBe(true);
  fireEvent.click(button(en.reset.button));
  const card = within(screen.getByRole('dialog'));
  expect(card.getByText('A new ticket')).toBeTruthy();
  fireEvent.change(card.getByRole('textbox'), { target: { value: 'As it was before' } });
  await act(async () => fireEvent.click(card.getByRole('button', { name: en.reset.button })));
  expect(mocked).toHaveBeenLastCalledWith('/admin/news', { method: 'POST', body: { off: [], reason: 'As it was before' } });
  expect(screen.getByText(en.reset.same)).toBeTruthy();
});
