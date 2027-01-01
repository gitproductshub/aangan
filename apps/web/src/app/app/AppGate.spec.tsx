import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/messages';
import { setLookingAt } from '../../lib/look';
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
  planDaysLeft?: number;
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
    if (String(url).endsWith('/broker/customers/day')) return new Response(JSON.stringify({ calls: [], callsTotal: 0, notes: [], visits: [] }));
    if (String(url).includes('/broker/dashboard')) return new Response(null, { status: 500 });
    if (String(url).endsWith('/customer/home')) return new Response(null, { status: 500 });
    if (String(url).endsWith('/admin/notes')) return new Response('[]');
    if (String(url).endsWith('/customer/start')) return new Response(JSON.stringify({ guide: false, kinds: ['BUYER'], mode: 'BUY', city: 'Junagadh', phoneMasked: null }));
    if (String(url).endsWith('/my-plan')) return new Response(JSON.stringify({ plan: null, next: null, last: null, free: null, numbers: [], features: null, waiting: 0 }));
    if (String(url).endsWith('/my-plan/choices')) return new Response('[]');
    if (String(url).endsWith('/my-bills/now')) return new Response(JSON.stringify({ open: true, waiting: null }));
    if (String(url).includes('/my-bills?')) return new Response(JSON.stringify({ items: [], total: 0, nextCursor: null }));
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
    setLookingAt(null);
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

  it('broker: his menu (owner, 28/12/2026) with the greeting and role', async () => {
    serve(base);
    renderWithPrefs(
      <AppGate>
        <PanelHome />
      </AppGate>,
    );
    expect(await screen.findAllByText('Ramesh Patel', { exact: false })).not.toHaveLength(0);
    const side = screen.getByRole('navigation', { name: MESSAGES.en.panel.sideMenu });
    expect(Array.from(side.querySelectorAll('a')).map((a) => a.textContent)).toEqual(['Home', 'Customers', 'Listings', 'Enquiries', 'Deals', 'Diary', 'Friends', 'Agreements', 'Reports', 'Profile', 'Promote', 'Plan', 'Settings']);
    expect(screen.getAllByText('Broker').length).toBeGreaterThan(0);
    // Active member: no trial card, no banner.
    expect(screen.queryByText(/days left/i)).toBeNull();
  });

  it.each([
    ['CUSTOMER', 12, ['Home', 'Search', 'Saved']],
    ['BUILDER', 12, ['Home', 'Projects', 'Enquiries']],
    ['DEVELOPER', 13, ['Home', 'Projects', 'Land']],
    ['VENDOR', 10, ['Home', 'Enquiries', 'Shop']],
    ['SUPER_ADMIN', 19, ['Home', 'Approvals', 'Members']],
    ['STAFF', 4, ['Home', 'Number changes', 'RERA']],
  ])('%s has its own menu of %i lines, Settings at the end', async (role, many, first) => {
    serve({ ...base, role, ...(role === 'STAFF' && { rights: ['members.phone', 'verify.rera'] }) });
    renderWithPrefs(
      <AppGate>
        <PanelHome />
      </AppGate>,
    );
    const side = await screen.findByRole('navigation', { name: MESSAGES.en.panel.sideMenu });
    const lines = Array.from(side.querySelectorAll('a')).map((a) => a.textContent);
    expect(lines).toHaveLength(many);
    expect([...lines.slice(0, 3), lines.at(-1)]).toEqual([...first, 'Settings']);
    // A customer's Home is BUY / SELL / RENT (Phase 3.1).
    if (role === 'CUSTOMER') expect(await screen.findByRole('group', { name: MESSAGES.en.customer.modeLabel })).toBeTruthy();
  });

  it('no internet: a member stays on the page he is on; Super Admin does not', async () => {
    for (const [role, sessionKind, stays] of [['CUSTOMER', 'remembered', true], ['SUPER_ADMIN', 'admin', false]] as const) {
      replace.mockClear();
      serve({ ...base, role, sessionKind });
      renderWithPrefs(
        <AppGate>
          <p>The page</p>
        </AppGate>,
      );
      await screen.findByText('The page');
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('no internet'));
      await act(async () => {
        window.dispatchEvent(new Event('focus'));
        await new Promise((done) => setTimeout(done, 1000));
      });
      expect(replace.mock.calls).toEqual(stays ? [] : [['/login']]);
      expect(Boolean(screen.queryByText('The page'))).toBe(true);
      cleanup();
    }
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
    expect(await screen.findByRole('link', { name: 'Call' })).toBeTruthy();
  });

  it.each([
    ['/app/account', 'Manage account'],
    ['/app/agreements', 'My agreements'],
    ['/app/plan/one', 'Payment'],
    ['/app/help', 'Help'],
  ])('demo ended: %s stays open, any other page is the plan screen', async (path, title) => {
    location.pathname = path;
    serve({ ...base, role: 'BROKER', status: 'DEMO_EXPIRED' });
    renderWithPrefs(
      <AppGate>
        <p>the page</p>
      </AppGate>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeTruthy();
    expect(screen.getByText('the page')).toBeTruthy();
    expect(screen.queryByText(MESSAGES.en.panel.expiredTitle)).toBeNull();
  });

  it('the last days of a plan: how many are left and "Renew", like the days of the demo; not in a team, not while there is time', async () => {
    serve({ ...base, role: 'BROKER', planDaysLeft: 2 });
    const { unmount } = renderWithPrefs(
      <AppGate>
        <PanelHome />
      </AppGate>,
    );
    expect((await screen.findAllByText('Plan: 2 days left')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Renew')[0]!.closest('a')!.getAttribute('href')).toBe('/app/plan');
    unmount();
    serve({ ...base, role: 'BROKER' });
    renderWithPrefs(
      <AppGate>
        <PanelHome />
      </AppGate>,
    );
    await screen.findAllByRole('navigation');
    expect(screen.queryByText('Renew')).toBeNull();
  });

  it('a menu page that is not built shows Coming soon; a page not in the role menu goes Home', async () => {
    location.pathname = '/app/projects';
    serve({ ...base, role: 'BUILDER' });
    const { unmount } = renderWithPrefs(
      <AppGate>
        <PanelSection section="projects" />
      </AppGate>,
    );
    expect((await screen.findAllByText(MESSAGES.en.panel.soonTitle)).length).toBeGreaterThan(0);
    unmount();
    serve({ ...base, role: 'VENDOR' });
    renderWithPrefs(
      <AppGate>
        <PanelSection section="projects" />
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

  it('locked (Super Admin / staff after 30 minutes): only the lock screen; the code opens the page again', async () => {
    let open = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const path = String(url).replace('/api/v1', '');
      if (path === '/auth/session') return new Response(JSON.stringify(open ? { member: { ...base, role: 'STAFF', sessionKind: 'admin' } } : { member: null, locked: { fullName: 'Ramesh Patel' } }));
      if (path === '/account/consent') return new Response(JSON.stringify({ current: true, policyVersion: 'x' }));
      if (path === '/auth/unlock') {
        open = JSON.parse(String(init?.body)).code === '222222';
        return open ? new Response(null, { status: 204 }) : new Response(JSON.stringify({ refused: true, statusCode: 400, code: 'TWO_FACTOR_WRONG', attemptsLeft: 1 }));
      }
      return new Response(null, { status: 204 });
    });
    renderWithPrefs(
      <AppGate>
        <p>Secret page</p>
      </AppGate>,
    );
    expect(await screen.findByText(MESSAGES.en.lockScreen.title)).toBeTruthy();
    expect(screen.getByText('Ramesh Patel')).toBeTruthy();
    expect(screen.queryByText('Secret page')).toBeNull();
    fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '111111' } });
    expect(await screen.findByText('Wrong code. 1 try left.')).toBeTruthy();
    expect(screen.queryByText('Secret page')).toBeNull();
    fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '222222' } });
    expect(await screen.findByText('Secret page')).toBeTruthy();
    expect(screen.queryByText(MESSAGES.en.lockScreen.title)).toBeNull();
    expect(replace).not.toHaveBeenCalled();
  });

  it('staff look at a member (Phase 9.6): the bar on every page, Home = the pages that open, private pages stay shut, the way back to his page', async () => {
    const t = MESSAGES.en.look;
    const until = new Date(Date.now() + 14 * 60_000 + 30_000).toISOString();
    const urls = serve({ ...base, email: 'r•••@example.com', rights: [], look: { until } } as Member);
    const page = (
      <AppGate>
        <p>Page of the member</p>
      </AppGate>
    );
    const { unmount } = renderWithPrefs(page);
    const bar = await screen.findByRole('region', { name: 'Only looking: Ramesh Patel' });
    expect(bar.textContent).toContain('15 min');
    // Home of a broker has the numbers of his private book: only a list of pages here.
    expect(screen.queryByText('Page of the member')).toBeNull();
    const links = within(screen.getByRole('list', { name: t.pages })).getAllByRole('link').map((l) => l.getAttribute('href'));
    expect(links).toContain('/app/listings');
    for (const shut of ['/app/customers', '/app/enquiries', '/app/diary', '/app/network', '/app/deals', '/app/agreements', '/app/account', '/app']) expect(links).not.toContain(shut);
    unmount();
    location.pathname = '/app/customers';
    const second = renderWithPrefs(page);
    expect(await screen.findByText(t.shut[0]!)).toBeTruthy();
    second.unmount();
    location.pathname = '/app/listings';
    renderWithPrefs(page);
    expect(await screen.findByText('Page of the member')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t.stopLong }));
    await waitFor(() => expect(urls.some((u) => u.endsWith('/auth/look/end'))).toBe(true));
  });

  it('Switch panel: the bar with the way back is there for a test account, also on its agreement screen, and for nobody else', async () => {
    const urls = serve({ ...base, email: '', test: true } as Member);
    const { unmount } = renderWithPrefs(
      <AppGate>
        <PanelHome />
      </AppGate>,
    );
    const bar = await screen.findByRole('region', { name: MESSAGES.en.switchPanel.title });
    expect(bar.textContent).toContain('Testing: Broker');
    expect(screen.getAllByText(MESSAGES.en.switchPanel.account).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Back to Super Admin' })).toBeTruthy();
    expect(urls.some((u) => u.endsWith('/auth/test/end'))).toBe(false);
    unmount();
    serve(base);
    renderWithPrefs(
      <AppGate>
        <PanelHome />
      </AppGate>,
    );
    await screen.findAllByText('Ramesh Patel', { exact: false });
    expect(screen.queryByRole('button', { name: 'Back to Super Admin' })).toBeNull();
  });
});
