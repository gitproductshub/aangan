import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithPrefs } from '../../../test-utils';
import { PhoneChangesScreen, ShopBadgesScreen } from '../_admin/RequestsScreen';
import { type Member, MemberProvider } from '../member-context';
import { StaffHome } from './StaffHome';

const staff: Member = { id: 's1', fullName: 'Meena Joshi', email: 'm@example.com', role: 'STAFF', status: 'ACTIVE', sessionKind: 'admin', demo: null, rowsPerPage: 20, rights: ['members.phone', 'verify.vendor'] };
const who = { id: 'r1', fullName: 'Kiran Joshi', role: 'VENDOR', status: 'ACTIVE', city: 'Junagadh', askedAt: '2026-12-29T06:00:00.000Z', otherAccount: false, approved: null, outcome: null, decidedAt: null, decidedBy: null, reason: null, canGiveAgain: false };
const phone = { ...who, oldPhone: '+91 98••••3210', newPhone: '+91 91••••5678' };
const shop = { ...who, number: 'Kala Interiors, Station Road', shop: { id: 'v1', phone: '+91 98••••3210', categories: [] } };
let sent: string[];

/** `wide` = the computer's table. */
const show = async (ui: React.ReactElement, member = staff, wide = true) => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: wide, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  renderWithPrefs(<MemberProvider value={member}>{ui}</MemberProvider>);
  await act(async () => {});
};
const tap = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
  await act(async () => {});
};

describe('Staff panel', () => {
  beforeEach(() => {
    sent = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const path = String(url).replace('/api/v1', '');
      if (init?.method === 'POST') sent.push(path);
      const answer = path === '/staff/numbers' ? { phones: 3, shops: 0 } : path.endsWith('/phone-changes/r1/number') ? { oldPhone: '+91 98765 43210', newPhone: '+91 91234 55678' } : path.endsWith('/shops/r1/number') ? { phone: '+91 98765 43210' } : { items: [path.includes('/shops') ? shop : phone], total: 1, nextCursor: null };
      return new Response(JSON.stringify(answer));
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('Home: a line for each right with what waits; a role without work says so', async () => {
    await show(<StaffHome />);
    expect(screen.getAllByRole('link').map((a) => a.textContent)).toEqual(['Number changesMembers who asked for a new number3', 'Shop badgesVendors who ask for the badge']);
    cleanup();
    await show(<StaffHome />, { ...staff, rights: [] });
    expect(screen.getByText('No work here yet')).toBeTruthy();
  });

  it.each([true, false])('a number is short; "Show number" brings it in full (computer: %s)', async (wide) => {
    await show(<PhoneChangesScreen />, staff, wide);
    if (!wide) await tap('View: Kiran Joshi');
    expect(document.body.textContent).not.toContain('98765');
    await tap('Show number: Kiran Joshi');
    expect(sent).toEqual(['/admin/phone-changes/r1/number']);
    expect(screen.getAllByText('+91 91234 55678').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /^Show number/ })).toBeNull();
  });

  it('a shop: its number the same way; the test accounts are Super Admin\'s alone', async () => {
    await show(<ShopBadgesScreen />);
    expect(screen.queryByRole('button', { name: 'Test accounts' })).toBeNull();
    await tap('Show number: Kiran Joshi');
    expect(screen.getByText('+91 98765 43210')).toBeTruthy();
    cleanup();
    await show(<ShopBadgesScreen />, { ...staff, role: 'SUPER_ADMIN', rights: [] });
    expect(screen.queryByRole('button', { name: /^Show number/ })).toBeNull();
  });
});
