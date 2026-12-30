import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { en } from '../../../i18n/en';
import { api } from '../../../lib/api';
import { renderWithPrefs } from '../../../test-utils';
import { type Member, MemberProvider } from '../member-context';
import { WatchScreen, type WatchTab } from './WatchScreen';
import { type AlertRow, areaText, LIMIT_NAMES, sizeText } from './watch-types';

vi.mock('../../../lib/api', () => ({ api: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/app/settings/watch' }));
const mocked = vi.mocked(api);
const t = en.watch;
const of = (n: number) => Object.fromEntries(LIMIT_NAMES.map((name) => [name, n])) as Record<(typeof LIMIT_NAMES)[number], number>;
const AT = '2026-12-30T06:00:00.000Z';
const alert = (id: string, more: Partial<AlertRow>): AlertRow => ({ id, kind: 'LOGIN', ip: '49.36.10.7', blocked: false, member: null, company: null, number: 50, at: AT, lastAt: AT, seen: false, ...more });
let answers: Record<string, unknown>;
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
const card = () => within(screen.getByRole('dialog'));
const show = async (start: WatchTab, open?: string) => {
  renderWithPrefs(<MemberProvider value={{ id: 'a0', role: 'SUPER_ADMIN' } as Member}><WatchScreen start={start} open={open} /></MemberProvider>, { locale: 'en' });
  await act(async () => {});
};
const why = () => fireEvent.change(card().getByLabelText(en.admin.reason), { target: { value: 'It copies every page' } });
const sent = (path: string) => mocked.mock.calls.filter(([p]) => p === path).flatMap(([, o]) => o?.body ?? []);

beforeEach(() => {
  answers = {
    '/admin/watch': { waiting: 2, limits: { now: { ...of(60), search: 700 }, defaults: of(60), least: of(10), most: 100_000 }, perDay: { listings: 20, enquiries: 30 }, own: '49.36.10.9' },
    '/admin/watch/alerts': {
      items: [alert('a1', {}), alert('a2', { kind: 'DATA', ip: null, number: 80, member: { id: 'm1', fullName: 'Ramesh Patel', role: 'BROKER' } }), alert('a3', { kind: 'COMPANY', ip: null, number: null, company: 'email', seen: true }), alert('a4', { ip: '49.36.10.9' })],
      total: 4,
    },
    '/admin/watch/blocked': { items: [{ id: 'b1', net: '49.36.10.8', reason: 'Guesses codes', until: null, at: AT, by: 'Owner', state: 'ON' }, { id: 'b2', net: '49.36.10.6', reason: 'Old one', until: AT, at: AT, by: 'Owner', state: 'OVER' }], total: 2 },
    '/admin/watch/use': [{ member: { id: 'm1', fullName: 'Ramesh Patel', role: 'BROKER' }, count: 1200, refused: 3, bytes: 12_400_000, ms: 42, lastAt: AT }, { member: null, count: 300, refused: 0, bytes: 4000, ms: 20, lastAt: AT }],
    '/admin/watch/use/one': { days: [{ day: '2026-12-29', count: 200 }, { day: '2026-12-30', count: 1000 }], rows: [{ route: 'GET /my-listings', count: 1000, refused: 0, bytes: 1, ms: 1, lastAt: AT }] },
  };
  mocked.mockReset();
  mocked.mockImplementation((path) => Promise.resolve({ ok: true, data: answers[path.split('?')[0]!] } as never));
});
afterEach(cleanup);

it('an alert of a connection: opened it counts as seen, and the connection can be blocked, a day first', async () => {
  await show('alerts');
  expect(button(`${t.tabs.alerts} (2)`)).toBeTruthy();
  await act(async () => fireEvent.click(screen.getAllByRole('button', { name: `${en.admin.view}: ${t.kinds.LOGIN}` })[0]!));
  expect(mocked).toHaveBeenCalledWith('/admin/watch/alerts/a1/seen', { method: 'POST', body: {} });
  expect(card().getByText('50 tries in 15 minutes')).toBeTruthy();
  fireEvent.click(card().getByRole('button', { name: t.blockNew }));
  expect(card().getByLabelText<HTMLInputElement>(t.address).value).toBe('49.36.10.7');
  why();
  await act(async () => fireEvent.click(card().getByRole('button', { name: t.block })));
  expect(sent('/admin/watch/blocked')).toEqual([{ address: '49.36.10.7', reason: 'It copies every page', days: 1 }]);
});

it('his own connection cannot be blocked; a member is opened instead; a service has no button', async () => {
  await show('alerts');
  const open = async (name: string, n = 0) => act(async () => fireEvent.click(screen.getAllByRole('button', { name: `${en.admin.view}: ${name}` })[n]!));
  await open(t.kinds.LOGIN, 1);
  expect(card().queryByRole('button', { name: t.blockNew })).toBeNull();
  fireEvent.click(card().getByRole('button', { name: en.common.close }));
  await open(t.kinds.DATA);
  expect(card().getByRole('link', { name: t.openMember }).getAttribute('href')).toBe('/app/members/m1');
  fireEvent.click(card().getByRole('button', { name: en.common.close }));
  await open(t.kinds.COMPANY);
  expect(card().getByText('Email')).toBeTruthy();
});

it('the message on the phone opens its own alert', async () => {
  answers['/admin/watch/alerts'] = { items: [alert('a2', { kind: 'DATA', ip: null, member: { id: 'm1', fullName: 'Ramesh Patel', role: 'BROKER' } })], total: 1 };
  await show('alerts', 'a2');
  expect(mocked.mock.calls.some(([p]) => p === '/admin/watch/alerts?id=a2')).toBe(true);
  expect(card().getByText('Ramesh Patel')).toBeTruthy();
});

it('a limit: only a possible number, with a reason; back to default says what goes back to what', async () => {
  await show('limits');
  fireEvent.click(button(`${en.admin.view}: ${t.names.login}`));
  why();
  const save = card().getByRole<HTMLButtonElement>('button', { name: en.staff.save });
  const type = (value: string) => fireEvent.change(card().getByLabelText(t.limitNew), { target: { value } });
  expect(save.disabled).toBe(true);
  type('3');
  expect(card().getAllByText('From 10 to 1,00,000')).toHaveLength(2);
  expect(save.disabled).toBe(true);
  type('120');
  await act(async () => fireEvent.click(save));
  expect(sent('/admin/watch/limits')).toEqual([{ what: 'login', value: 120, reason: 'It copies every page' }]);
  expect(screen.getByRole('link', { name: `${en.admin.view}: ${t.perDay}` }).getAttribute('href')).toBe('/app/settings/listings');
  fireEvent.click(button(en.reset.button));
  expect(card().getByText('700')).toBeTruthy();
});

it('blocked: only one that is still blocked can be opened again', async () => {
  await show('blocked');
  fireEvent.click(button(`${en.admin.view}: 49.36.10.6`));
  expect(card().queryByRole('button', { name: t.open })).toBeNull();
  fireEvent.click(card().getByRole('button', { name: en.common.close }));
  fireEvent.click(button(`${en.admin.view}: 49.36.10.8`));
  expect(card().getByText(t.untilOpen)).toBeTruthy();
  fireEvent.click(card().getByRole('button', { name: t.open }));
  why();
  await act(async () => fireEvent.click(card().getByRole('button', { name: t.open })));
  expect(sent('/admin/watch/blocked/b1/open')).toEqual([{ reason: 'It copies every page' }]);
});

it('use: who, how often, how much; a tap shows what he used and on which day', async () => {
  await show('use');
  expect(screen.getByText('1,200')).toBeTruthy();
  expect(screen.getByText(t.visitors)).toBeTruthy();
  await act(async () => fireEvent.click(button(`${en.admin.view}: Ramesh Patel`)));
  expect(mocked).toHaveBeenCalledWith('/admin/watch/use/one?days=1&member=m1');
  expect(card().getByText('12.4 MB')).toBeTruthy();
  expect(card().getByText('GET /my-listings')).toBeTruthy();
  expect(card().getByText('29/12/2026')).toBeTruthy();
});

it('plain names for the parts of Aangan, and short sizes', () => {
  expect(areaText(en as never, 'POST /my-listings/:id')).toBe(t.areas.listings);
  expect(areaText(en as never, 'GET /broker/diary')).toBe(en.panel.role.BROKER);
  expect(areaText(en as never, 'GET /something-new')).toBe(t.areas.general);
  expect([sizeText(900), sizeText(2_340_000), sizeText(340_000_000)]).toEqual(['1 KB', '2.3 MB', '340 MB']);
});
