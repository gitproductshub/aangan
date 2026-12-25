import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { location, renderWithPrefs } from '../../../test-utils';
import { type Member, MemberProvider } from '../member-context';
import { ControlTable, RowButton } from './ControlTable';
import { ListsScreen } from './ListsScreen';
import { PhoneChangesScreen } from './RequestsScreen';
import { TeamScreen } from './TeamScreen';

const admin: Member = { id: 'a', fullName: 'Admin', email: 'a@example.com', role: 'SUPER_ADMIN', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20 };
const show = (ui: React.ReactElement, locale: 'en' | 'hi' | 'gu' = 'en') => renderWithPrefs(<MemberProvider value={admin}>{ui}</MemberProvider>, { locale });
function screenIs(width: number): void {
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: width >= Number(/min-width: (\d+)px/.exec(q)?.[1] ?? Infinity), addEventListener: vi.fn(), removeEventListener: vi.fn() }));
}
const serve = (items: object[]) => vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({ items, total: items.length, page: 1, pageSize: 20 })));
const heads = () => screen.getAllByRole('columnheader').map((h) => h.textContent);
const person = (id: string, more: object = {}) => ({ id, fullName: `Ramesh ${id}`, email: `${id}@example.com`, open: true, twoFactorOn: true, lastSeenAt: null, createdAt: '2026-12-17T10:00:00Z', me: false, ...more });
const city = { id: 'c1', kind: 'CITY', en: 'Junagadh', hi: 'जूनागढ़', gu: 'જૂનાગઢ', shown: true, areas: 3 };

// Owner, 24/12/2026: "Aangan control" as tables on a computer; lines of one card on a phone.
describe('Aangan control: tables on a computer', () => {
  beforeEach(() => {
    screenIs(1280);
    location.search = '?show=cities';
  });
  afterEach(() => {
    location.search = '';
    cleanup();
    vi.restoreAllMocks();
  });

  it('the Action column is there only when a row has a button', () => {
    const table = (button: boolean) => (
      <ControlTable
        list={{ items: [{ id: '1' }, { id: '2' }], failed: false, load: vi.fn() }}
        empty={{ icon: '', title: 'Nothing' }}
        columns={[{ label: 'Name', cell: (r) => r.id }]}
        action={{ label: 'Action', cell: (r) => (button && r.id === '2' ? <RowButton text="End" name="two" onClick={vi.fn()} /> : null) }}
      />
    );
    show(table(false));
    expect(heads()).toEqual(['Name']);
    cleanup();
    show(table(true));
    expect(heads()).toEqual(['Name', 'Action']);
    expect(screen.getAllByRole('button', { name: 'End: two' })).toHaveLength(1);
  });

  it('loading failed = "Try again"; nothing in the list = its own words, no empty table', () => {
    const table = (items: { id: string }[] | null) => <ControlTable list={{ items, failed: true, load: vi.fn() }} empty={{ icon: '', title: 'No one is waiting', sub: 'Later' }} columns={[]} />;
    show(table(null));
    expect(screen.getByRole('button')).toBeTruthy();
    cleanup();
    show(table([]));
    expect(screen.getByText('No one is waiting')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('Super Admins: only "You" = no Action; somebody else can be closed, "You" never', async () => {
    serve([person('me', { me: true })]);
    show(<TeamScreen />);
    await waitFor(() => expect(heads()).toEqual(['Person', 'Last used', 'Since', 'Status']));
    expect(screen.getByText('17/12/2026')).toBeTruthy();
    cleanup();
    serve([person('me', { me: true }), person('two')]);
    show(<TeamScreen />);
    await waitFor(() => expect(heads()).toHaveLength(5));
    const [, me, two] = screen.getAllByRole('row');
    expect(within(me!).queryByRole('button')).toBeNull();
    expect(within(two!).getByRole('button', { name: /^Close access/ })).toBeTruthy();
  });

  it('cities: the name in the language of the screen, the other two as columns, areas as a link', async () => {
    serve([city]);
    show(<ListsScreen />);
    await waitFor(() => expect(heads()).toEqual(['City', 'Hindi', 'Gujarati', 'Areas', 'Action']));
    expect(screen.getByRole('link', { name: 'Junagadh: Areas: 3' }).getAttribute('href')).toBe('/app/settings/lists/c1');
    cleanup();
    serve([city]);
    show(<ListsScreen />, 'hi');
    await waitFor(() => expect(screen.getAllByRole('columnheader')).toHaveLength(5));
    expect(within(screen.getAllByRole('row')[1]!).getAllByRole('cell').slice(0, 3).map((c) => c.textContent)).toEqual(['जजूनागढ़', 'Junagadh', 'જૂનાગઢ']);
  });

  // Owner's phone photos, 24/12/2026: lines of one card; the buttons are in the card in the middle.
  it('a phone and a tablet: one line each, a tap opens the card; areas is a page of its own', async () => {
    for (const width of [390, 1024]) {
      screenIs(width);
      serve([city]);
      show(<ListsScreen />);
      await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(1));
      expect(screen.queryByRole('table')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
      expect(screen.getByRole('link', { name: 'Junagadh: Areas: 3' })).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'View: Junagadh' }));
      const card = within(screen.getByRole('dialog', { name: 'Junagadh' }));
      expect(card.getAllByRole('definition').map((d) => d.textContent)).toEqual(['Junagadh', 'जूनागढ़', 'જૂનાગઢ']);
      // Edit, Cancel: back on the card; X: back on the list.
      fireEvent.click(card.getByRole('button', { name: 'Edit' }));
      expect(screen.getByRole('dialog', { name: 'Change name' })).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      fireEvent.click(within(screen.getByRole('dialog', { name: 'Junagadh' })).getByRole('button', { name: 'Close' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      cleanup();
    }
  });

  it('a phone: the card of "You" has no button, another Super Admin can be closed', async () => {
    screenIs(390);
    serve([person('me', { me: true }), person('two')]);
    show(<TeamScreen />);
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(2));
    const buttons = (name: string) => {
      fireEvent.click(screen.getByRole('button', { name: `View: ${name}` }));
      const names = within(screen.getByRole('dialog', { name })).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent);
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
      return names;
    };
    expect(buttons('Ramesh me')).toEqual(['Close']);
    expect(buttons('Ramesh two')).toEqual(['Close', 'Close access']);
  });

  it('a phone: nobody waits = the picture with its words, no page numbers', async () => {
    screenIs(390);
    serve([]);
    show(<PhoneChangesScreen />);
    await waitFor(() => expect(screen.getByText('No one is waiting')).toBeTruthy());
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.queryByRole('list')).toBeNull();
  });
});
