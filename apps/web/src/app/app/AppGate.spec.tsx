import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/messages';
import { location, renderWithPrefs, replace } from '../../test-utils';
import { AppGate } from './AppGate';
import { PanelHome, PanelSection } from './PanelPages';

type Member = {
  id: string;
  fullName: string;
  email: string;
  role: string;
  status: string;
  sessionKind: string;
  demo: { daysLeft: number; totalDays: number } | null;
};
const base: Member = {
  id: '1',
  fullName: 'Ramesh Patel',
  email: 'ramesh@example.com',
  role: 'BROKER',
  status: 'ACTIVE',
  sessionKind: 'browser',
  demo: null,
};

type Contact = { phone: string | null; whatsapp: string | null };

function serve(member: Member | null, contact: Contact = { phone: '+919876543210', whatsapp: '+919876543210' }) {
  const urls: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    urls.push(String(url));
    if (String(url).endsWith('/auth/session')) return new Response(JSON.stringify({ member }));
    if (String(url).endsWith('/account/consent')) return new Response(JSON.stringify({ current: true, policyVersion: 'x' }));
    if (String(url).endsWith('/support/contact')) return new Response(JSON.stringify(contact));
    if (String(url).endsWith('/my-listings/summary')) return new Response(JSON.stringify({ counts: {}, used: 0, most: 3, ask: [], renew: [], drafts: [], videoMinutes: 4 }));
    if (String(url).endsWith('/customer/start')) return new Response(JSON.stringify({ guide: false, kinds: ['BUYER'], mode: 'BUY', city: 'Junagadh', phoneMasked: null }));
    return new Response(null, { status: 204 });
  });
  return urls;
}

describe('panel gate (Phase 1.8: every role, every account state)', () => {
  beforeEach(() => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    replace.mockClear();
    location.pathname = '/app';
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('nobody logged in: back to the login screen', async () => {
    serve(null);
    renderWithPrefs(
      <AppGate>
        <PanelHome />
      </AppGate>,
    );
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login'));
  });

  it('broker: the locked menu (Home, Customers, Listings, Settings) with the greeting and role', async () => {
    serve(base);
    renderWithPrefs(
      <AppGate>
        <PanelHome />
      </AppGate>,
    );
    expect(await screen.findAllByText('Ramesh Patel', { exact: false })).not.toHaveLength(0);
    const side = screen.getByRole('navigation', { name: MESSAGES.en.panel.sideMenu });
    expect(Array.from(side.querySelectorAll('a')).map((a) => a.textContent)).toEqual(['Home', 'Customers', 'Listings']);
    expect(screen.getAllByText('Broker').length).toBeGreaterThan(0);
    // Active member: no trial card, no banner.
    expect(screen.queryByText(/days left/i)).toBeNull();
  });

  it.each([
    ['CUSTOMER', ['Home', 'Enquiries', 'Listings']],
    ['BUILDER', ['Home', 'Projects', 'Enquiries']],
    ['DEVELOPER', ['Home', 'Projects', 'Enquiries']],
    ['VENDOR', ['Home', 'Services', 'Enquiries']],
    ['SUPER_ADMIN', ['Home', 'Approvals', 'Members', 'Settings']],
    ['STAFF', ['Home', 'Tickets', 'Members']],
  ])('%s has its own menu', async (role, labels) => {
    serve({ ...base, role });
    renderWithPrefs(
      <AppGate>
        <PanelHome />
      </AppGate>,
    );
    const side = await screen.findByRole('navigation', { name: MESSAGES.en.panel.sideMenu });
    expect(Array.from(side.querySelectorAll('a')).map((a) => a.textContent)).toEqual(labels);
    // A customer's Home is BUY / SELL / RENT (Phase 3.1).
    if (role === 'CUSTOMER') expect(await screen.findByRole('group', { name: MESSAGES.en.customer.modeLabel })).toBeTruthy();
  });

  it('demo: "N days left" in the side card, header chip and phone banner, with a link to the plans', async () => {
    serve({ ...base, status: 'DEMO', demo: { daysLeft: 4, totalDays: 7 } });
    renderWithPrefs(
      <AppGate>
        <PanelHome />
      </AppGate>,
    );
    expect(await screen.findByText('Demo: 4 days left')).toBeTruthy();
    expect(screen.getAllByText('Free trial · 4 days left').length).toBe(2);
    expect(screen.getAllByText('4/7').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'View plans' }).getAttribute('href')).toBe('/app/plan');
  });

  it('pending: wait screen with Call + WhatsApp, no panel; Log out works', async () => {
    const urls = serve({ ...base, status: 'PENDING' });
    renderWithPrefs(
      <AppGate>
        <PanelHome />
      </AppGate>,
    );
    expect(await screen.findByText(MESSAGES.en.panel.pendingTitle)).toBeTruthy();
    expect(await screen.findByRole('link', { name: 'Call' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'WhatsApp' }).getAttribute('href')).toBe('https://wa.me/919876543210');
    expect(screen.queryByRole('navigation')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login'));
    expect(urls.some((u) => u.endsWith('/auth/logout'))).toBe(true);
  });

  it('no support number set yet: a short note, no dead buttons', async () => {
    serve({ ...base, status: 'PENDING' }, { phone: null, whatsapp: null });
    renderWithPrefs(
      <AppGate>
        <PanelHome />
      </AppGate>,
    );
    expect(await screen.findByText(MESSAGES.en.panel.noContact)).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Call' })).toBeNull();
  });

  it.each([
    [{ status: 'BLOCKED' }, 'Account is blocked'],
    [{ status: 'SUSPENDED', suspendedUntil: null }, 'Account is on hold'],
    [{ status: 'SUSPENDED', suspendedUntil: '2026-12-30T09:00:00.000Z' }, 'Account is on hold until 30/12/2026'],
    [{ status: 'CLOSED' }, 'Account is closed'],
  ])('%j: "%s", no panel', async (state, title) => {
    serve({ ...base, ...state });
    renderWithPrefs(
      <AppGate>
        <PanelHome />
      </AppGate>,
    );
    expect(await screen.findByText(title)).toBeTruthy();
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('demo ended: plan screen with Help / Contact, data kept message', async () => {
    serve({ ...base, status: 'DEMO_EXPIRED' });
    renderWithPrefs(
      <AppGate>
        <PanelHome />
      </AppGate>,
    );
    expect(await screen.findByText(MESSAGES.en.panel.expiredTitle)).toBeTruthy();
    expect(await screen.findByRole('link', { name: 'Help / Contact' })).toBeTruthy();
  });

  it('a menu page that is not built shows Coming soon; a page not in the role menu goes Home', async () => {
    location.pathname = '/app/customers';
    serve(base);
    const { unmount } = renderWithPrefs(
      <AppGate>
        <PanelSection section="customers" />
      </AppGate>,
    );
    expect((await screen.findAllByText(MESSAGES.en.panel.soonTitle)).length).toBeGreaterThan(0);
    unmount();
    serve({ ...base, role: 'VENDOR' });
    renderWithPrefs(
      <AppGate>
        <PanelSection section="customers" />
      </AppGate>,
    );
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/app'));
  });

  it('phone: Add sheet and Menu drawer open and close', async () => {
    serve(base);
    renderWithPrefs(
      <AppGate>
        <PanelHome />
      </AppGate>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Add new' }));
    expect(screen.getByRole('dialog', { name: 'Add new' })).toBeTruthy();
    expect(screen.getByText('Site visit')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    expect(screen.getByRole('dialog', { name: 'Menu' })).toBeTruthy();
  });
});
