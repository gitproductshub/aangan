import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { en } from '../i18n/en';
import { LISTING_RIGHTS, lineOf, menuOf } from './panel-menu';
import type { AccountRole } from './panel-nav';

const app = path.join(import.meta.dirname, '..', 'app', 'app');
const words = (role: AccountRole, team?: string) => menuOf({ role, ...(team && { team: { role: team } }) }).map(({ word }) => en.panelMenu[word]);
/** Built pages without a line in the menu, each looked at: from where somebody comes there. */
const ELSEWHERE: Record<string, string> = {
  account: 'the menu under his picture (Manage account)',
  search: 'the search field on Home of Super Admin',
  todo: 'Home of Super Admin',
  // Reached from "Agreements", from Home, or from one property. The owner's list has "Agreements" for them.
  'with-broker': 'one property',
  given: 'Home of a broker',
  'add-for': 'Home, or the link of a friend',
  network: 'Home of a broker (not in the list of the owner)',
  help: 'the Help button on every screen',
  notifications: 'the bell on every screen',
  'my-tickets': 'Help',
  locker: 'the project whose papers he asked for, and Enquiries',
  invest: 'one project',
  partner: 'one company',
  partners: 'Enquiries',
  'SUPER_ADMIN follow-up': 'the list of support; his own page of it comes with Part 10',
  'CUSTOMER friends': 'Home of a customer (not in the list of the owner)',
  'CUSTOMER plan': 'Home of a customer (not in the list of the owner)',
  'DEVELOPER find': 'Home of a developer (not in the list of the owner)',
  'DEVELOPER saved': 'Home of a developer (not in the list of the owner)',
  'DEVELOPER requirements': 'Home of a developer (not in the list of the owner)',
};
/** The roles that a page names in its guard (`CustomerOnly`, `AdminOnly`); none = every role decides inside the page. */
function rolesOf(page: string): string[] {
  const text = readFileSync(path.join(app, page, 'page.tsx'), 'utf8');
  if (text.includes('<AdminOnly') && page !== 'listings') return ['SUPER_ADMIN'];
  const guard = /<CustomerOnly([^\n]*)>/.exec(text)?.[1];
  if (guard === undefined) return [];
  const only = /only=(\{\[[^\]]*\]\}|"[A-Z]+")/.exec(guard)?.[1]?.match(/[A-Z]{3,}/g);
  return [...(only ?? ['CUSTOMER', ...['broker', 'builder', 'vendor', 'developer'].filter((r) => guard.split(/\s+/).includes(r)).map((r) => r.toUpperCase())]), ...(guard.includes('admin=') ? ['SUPER_ADMIN'] : [])];
}

describe('the menu at the side, every role (owner rule 28/12/2026)', () => {
  it('has the pages in the order of the owner', () => {
    expect(words('CUSTOMER')).toEqual(['Home', 'Search', 'Saved', 'My property', 'Enquiries', 'What I need', 'Agreements', 'Papers', 'Loan', 'Home setup', 'Settings']);
    expect(words('BROKER')).toEqual(['Home', 'Customers', 'Listings', 'Enquiries', 'Deals', 'Diary', 'Friends', 'Agreements', 'Reports', 'Profile', 'Plan', 'Settings']);
    expect(words('BUILDER')).toEqual(['Home', 'Projects', 'Enquiries', 'Visits', 'Brokers', 'Agreements', 'Company', 'Team', 'Reports', 'Plan', 'Settings']);
    expect(words('DEVELOPER')).toEqual(['Home', 'Projects', 'Land', 'Property for sale', 'Enquiries', 'Investors', 'Brokers', 'Agreements', 'Company', 'Reports', 'Plan', 'Settings']);
    expect(words('VENDOR')).toEqual(['Home', 'Enquiries', 'Shop', 'Services', 'Old work', 'Ratings', 'Agreements', 'Plan', 'Settings']);
    expect(words('SUPER_ADMIN')).toEqual(['Home', 'Approvals', 'Members', 'Listings', 'Check properties', 'Projects', 'Tickets', 'Complaints', 'Reviews', 'Agreements', 'Banner', 'Featured', 'Events', 'Aangan’s property', 'Switch panel', 'Reports', 'Settings']);
  });

  it('while Super Admin works as Aangan: its own few pages (Phase 10.9)', () => {
    expect(menuOf({ role: 'BROKER', house: true }).map(({ word }) => en.panelMenu[word])).toEqual(['Aangan’s property', 'Enquiries', 'Agreements', 'Settings']);
  });

  it('shows somebody of a builder only what he may open', () => {
    expect(words('BUILDER', 'MANAGER')).toEqual(['Home', 'Projects', 'Enquiries', 'Visits', 'Team', 'Reports', 'Settings']);
    expect(words('BUILDER', 'SALES')).toEqual(['Home', 'Projects', 'Enquiries', 'Visits', 'Settings']);
  });

  it('staff have only the lines their rights open (Phase 9.1)', () => {
    const lines = (...rights: string[]) => menuOf({ role: 'STAFF', rights }).map(({ word }) => en.panelMenu[word]);
    expect(lines()).toEqual(['Home', 'Settings']);
    expect(lines('members.phone', 'verify.rera', 'verify.vendor')).toEqual(['Home', 'Number changes', 'RERA', 'Shop badges', 'Settings']);
    expect(lines('verify.vendor')).toEqual(['Home', 'Shop badges', 'Settings']);
    // One of several rights is enough (Phase 9.7).
    for (const right of LISTING_RIGHTS) expect(lines(right)).toEqual(['Home', 'Listings', ...(right === 'listings.check' ? ['Check properties'] : []), 'Settings']);
    expect(lines('verify.documents')).toEqual(['Home', 'Papers of projects', 'Settings']);
    expect(lines('tickets.work')).toEqual(['Home', 'Tickets', 'Reports', 'Settings']);
    expect(lines('complaints.work')).toEqual(['Home', 'Complaints', 'Reports', 'Settings']);
    // Phase 9.10: who writes the help, and who only reads the reports.
    expect(lines('content.help')).toEqual(['Home', 'Help and notices', 'Settings']);
    expect(lines('reports.view')).toEqual(['Home', 'Reports', 'Settings']);
    // A right means nothing for another role.
    expect(menuOf({ role: 'CUSTOMER', rights: ['members.phone'] }).some(({ rights }) => rights)).toBe(false);
  });

  it('every page that is built has its line for each role that may open it, or a written reason; every line has its page', () => {
    const built = readdirSync(app, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(path.join(app, d.name, 'page.tsx')) && !d.name.startsWith('[')).map((d) => d.name);
    const roles = ['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR', 'SUPER_ADMIN'] as const;
    const lines = (role: AccountRole) => menuOf({ role }).map(({ href }) => href.replace(/^\/app\/?|\?.*$/g, ''));
    const without = built.flatMap((page) => {
      if (ELSEWHERE[page]) return [];
      const named = rolesOf(page);
      const missing = named.filter((role) => !lines(role as AccountRole).includes(page) && !ELSEWHERE[`${role} ${page}`]).map((role) => `${role} ${page}`);
      return named.length || roles.some((role) => lines(role).includes(page)) ? missing : [page];
    });
    expect(without).toEqual([]);
    for (const role of roles) for (const line of lines(role)) expect(line === '' || built.includes(line) || existsSync(path.join(app, line, 'page.tsx')), `${role} ${line}`).toBe(true);
  });

  it('knows the line of the page that is open', () => {
    const menu = menuOf({ role: 'DEVELOPER' });
    const at = (page: string, of: string | null = null) => lineOf(menu, page, of)?.word;
    expect([at('/app'), at('/app/enquiries'), at('/app/enquiries', 'investors'), at('/app/enquiries', 'owners'), at('/app/projects/7/brokers'), at('/app/find')]).toEqual(['home', 'enquiries', 'investors', 'enquiries', 'projects', undefined]);
  });
});
