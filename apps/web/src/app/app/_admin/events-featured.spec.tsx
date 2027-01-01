import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithPrefs } from '../../../test-utils';
import { type Member, MemberProvider } from '../member-context';
import { type AdminEvent, momentsOf, timeOf, wrongTime } from './event-types';
import { EventsScreen } from './EventsScreen';
import { FeaturedScreen } from './FeaturedScreen';

vi.mock('../../../lib/shrink', () => ({ smallPhoto: async (file: Blob) => file }));
const admin: Member = { id: 'a', fullName: 'Admin', email: 'a@example.com', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20 };
const three = (text: string) => ({ en: text, hi: `${text} हि`, gu: `${text} ગુ` });
const event = (id: string, more: Partial<AdminEvent> = {}): AdminEvent => ({ id, kind: 'EXPO', title: three(`Expo ${id}`), about: three('Many builders in one hall.'), by: 'Shanti Homes', city: null, cityId: null, place: 'Town hall', startsAt: '2027-01-05T04:30:00.000Z', endsAt: '2027-01-07T12:30:00.000Z', photo: null, link: null, paid: null, shown: true, ...more });
const listing = (id: string) => ({ id, purpose: 'SELL', status: 'LIVE', typeId: null, type: three('Flat'), form: 'FLAT', city: three('Junagadh'), area: null, bhk: 3, size: null, unit: null, price: 1, cover: null, owner: { fullName: 'Kiran Joshi' } });
const project = { id: 'p1', name: 'Shanti Heights', city: three('Junagadh'), area: null, cover: null, owner: { fullName: 'Mansukh', company: 'Shanti Homes' } };
const owner = { id: 'u1', fullName: 'Kiran Joshi', role: 'CUSTOMER', company: null };
let answers: Record<string, unknown>;
let sent: { path: string; body: unknown }[];
const page = (items: unknown[]) => ({ items, total: items.length, nextCursor: null });
const show = async (screenOf: React.ReactElement) => {
  renderWithPrefs(<MemberProvider value={admin}>{screenOf}</MemberProvider>);
  await act(async () => {});
};
const tap = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
  await act(async () => {});
};
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

beforeEach(() => {
  sent = [];
  answers = { '/lists/CITY': [] };
  // The table of a computer.
  window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const path = String(url).replace('/api/v1', '');
    if (init?.method !== 'POST') return new Response(JSON.stringify(Object.entries(answers).find(([start]) => path.startsWith(start))?.[1] ?? page([])));
    sent.push({ path, body: init.body ? JSON.parse(String(init.body)) : null });
    return new Response(JSON.stringify({ id: 'new' }), { status: 201 });
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Super Admin > Events (Phase 10.13)', () => {
  it('the time of an event in India: hours for an expo, whole days for an offer', () => {
    const time = { first: '05/01/2027', last: '07/01/2027', from: 600, until: 1080 };
    expect(momentsOf('EXPO', time)).toEqual({ startsAt: event('a').startsAt, endsAt: event('a').endsAt });
    expect(momentsOf('OFFER', time)).toEqual({ startsAt: '2027-01-04T18:30:00.000Z', endsAt: '2027-01-07T18:29:59.000Z' });
    expect(timeOf(event('a'))).toEqual(time);
    expect([wrongTime('EXPO', time), wrongTime('EXPO', { ...time, last: '04/01/2027' }), wrongTime('EXPO', { ...time, until: 600 }), wrongTime('OFFER', { ...time, until: 600 }), wrongTime('OFFER', { ...time, last: '31/02/2027' })]).toEqual([null, 'order', 'order', null, 'day']);
  });

  it('every event with its days; on and off with one tap', async () => {
    answers['/admin/events/numbers'] = { next: 2, over: 0 };
    answers['/admin/events'] = page([event('a'), event('b', { shown: false })]);
    await show(<EventsScreen />);
    const [first] = screen.getAllByRole('row').slice(1);
    expect(first?.textContent).toContain('05/01/2027 – 07/01/2027');
    expect(button('Coming (2)').getAttribute('aria-pressed')).toBe('true');
    await tap('Turn off: Expo a');
    await tap('Turn on: Expo b');
    expect(sent.map((s) => s.path)).toEqual(['/admin/events/a/off', '/admin/events/b/on']);
  });

  it('a festival offer: its title stands ready in three languages; only complete it can be saved, and it goes on at once', async () => {
    await show(<EventsScreen />);
    await tap('Add event');
    await tap('Diwali offer');
    expect((screen.getByLabelText('Title (ગુજરાતી)') as HTMLInputElement).value).toBe('દિવાળી ઑફર');
    for (const l of ['English', 'हिंदी', 'ગુજરાતી']) type(`What is it about (${l})`, 'No booking money until the festival.');
    expect(button('Save').disabled).toBe(true);
    type('First day', '01112027');
    type('Last day', '31102027');
    expect(screen.getByText('It ends before it starts.')).toBeTruthy();
    type('Last day', '05112027');
    expect(button('Save').disabled).toBe(false);
    type('Link of the button', 'http://example.com');
    expect(button('Save').disabled).toBe(true);
    type('Link of the button', '/projects');
    await tap('Save');
    expect(sent).toEqual([
      { path: '/admin/events', body: expect.objectContaining({ kind: 'OFFER', title: { en: 'Diwali offer', hi: 'दिवाली ऑफ़र', gu: 'દિવાળી ઑફર' }, startsAt: '2027-10-31T18:30:00.000Z', endsAt: '2027-11-05T18:29:59.000Z', link: '/projects', by: null, cityId: null, place: null }) },
      { path: '/admin/events/new/on', body: null },
    ]);
  });
});

describe('Super Admin > Featured (Phase 10.13)', () => {
  it('a property or a project is searched, then the days and why', async () => {
    answers['/admin/listings'] = page([listing('l1')]);
    answers['/admin/projects'] = page([project]);
    await show(<FeaturedScreen />);
    await tap('Make Featured');
    await tap(/^3 BHK Flat/);
    const go = () => within(screen.getByRole('dialog')).getByRole('button', { name: 'Make Featured' }) as HTMLButtonElement;
    expect(go().disabled).toBe(true);
    await tap('Choose another one');
    await tap('Project');
    await tap(/^Shanti Heights/);
    await tap('15 days');
    type('Reason', 'Opening week');
    fireEvent.click(go());
    await act(async () => {});
    expect(sent).toEqual([{ path: '/admin/featured', body: { projectId: 'p1', days: 15, reason: 'Opening week' } }]);
    expect(screen.getByText('Now it is Featured')).toBeTruthy();
  });

  it('says when it is not on the website now; days can be changed, and it can stop', async () => {
    answers['/admin/featured?tab=now'] = page([{ id: 's1', listing: listing('l1'), project: null, owner, open: false, until: '2099-01-01T18:29:59.000Z', since: '2026-12-30T00:00:00.000Z' }]);
    await show(<FeaturedScreen />);
    expect(screen.getByText('Not on the website')).toBeTruthy();
    await tap(/^Stop: 3 BHK/);
    type('Reason', 'Sold already');
    await tap('Stop');
    expect(sent).toEqual([{ path: '/admin/featured/s1/end', body: { reason: 'Sold already' } }]);
  });

  it('what a member asked for: the answer stands ready and goes to him', async () => {
    answers['/admin/featured/asked'] = page([{ id: 't1', listing: listing('l1'), project: null, owner, open: true, ticket: 1204, at: '2026-12-30T00:00:00.000Z', words: 'He wants it on top', there: false }]);
    await show(<FeaturedScreen />);
    await tap('Asked for');
    expect(screen.getByText('He wants it on top')).toBeTruthy();
    await tap(/^No: 3 BHK/);
    expect(button('No').disabled).toBe(true);
    fireEvent.change(screen.getByRole('combobox', { name: /ready/i }), { target: { value: 'Please add good photos first, then ask again.' } });
    await tap('No');
    expect(sent).toEqual([{ path: '/admin/featured/asked/t1/no', body: { reason: 'Please add good photos first, then ask again.' } }]);
  });
});
