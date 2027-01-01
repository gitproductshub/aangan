import type { StaffRight } from '@aangan/validation';
import type { Messages } from '../i18n/en';
import { BADGE, BAG, BANK, BILL, CALLS, CHECK, COIN, CROWN, DIARY, FACE, FEE, FLAG, HEART, LAND, MEGAPHONE, NOTE, PAPER, PHONE, PICTURES, REPORT, SEARCH, STAR, TAG, TALK } from './page-icons';
import { lookOfPage, type OffList } from './features';
import { ROLE_ICONS } from './role-icons';
import { ADD_ICON, type AccountRole, SECTION_ICON } from './panel-nav';

/**
 * The menu at the side of a computer and the one that opens on a phone: every page of the role that is built, in the owner's order (28/12/2026).
 * A page of a later Part gets its line here; without one `panel-menu.spec.ts` fails.
 */
export type MenuWord = keyof Messages['panelMenu'];
interface MenuPage {
  href: string;
  icon: string;
  word: MenuWord;
  /** Of a builder's company: who beside the owner may open it. */
  team?: 'ALL' | 'MANAGER';
  /** Of the staff panel (Part 9): any of these rights opens it. */
  rights?: readonly StaffRight[];
}
const SOFA = 'M5 11V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3M3 13a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v5H3zM6 18v2M18 18v2';
const SWAP = 'M4 8h13M14 5l3 3l-3 3M20 16H7M10 13l-3 3l3 3';
const QUESTION = 'M9.200 9a3 3 0 1 1 4.300 3c-1 .600-1.500 1-1.500 2M12 17v.010M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0';
const page = (href: string, icon: string, word: MenuWord, team?: MenuPage['team']): MenuPage => ({ href: `/app/${href}`, icon, word, ...(team && { team }) });

const HOME: MenuPage = { href: '/app', icon: SECTION_ICON.home, word: 'home', team: 'ALL' };
const SETTINGS = page('settings', SECTION_ICON.settings, 'settings', 'ALL');
const ENQUIRIES = page('enquiries', SECTION_ICON.enquiries, 'enquiries', 'ALL');
const PROJECTS = page('projects', SECTION_ICON.projects, 'projects', 'ALL');
const AGREEMENTS = page('agreements', PAPER, 'agreements');
const BROKERS = page('brokers', FEE, 'brokers');
const COMPANY = page('company', BAG, 'company');
const REPORTS = page('reports', REPORT, 'reports', 'MANAGER');
const PLAN = page('plan', BILL, 'plan');
/** Places on the website that a member pays for (Phase 11.9). */
const PROMOTE = page('promote', MEGAPHONE, 'promote');

/** The properties of the members: each of these rights has something to do there (Phase 9.7). */
export const LISTING_RIGHTS: readonly StaffRight[] = ['listings.approve', 'listings.edit', 'listings.status', 'listings.check'];
/** Reports of support (Phase 9.10): his own work, or that of the team. */
export const REPORT_RIGHTS: readonly StaffRight[] = ['tickets.work', 'complaints.work', 'tickets.lead', 'reports.view'];
const staff = (href: string, icon: string, word: MenuWord, ...rights: StaffRight[]): MenuPage => ({ ...page(href, icon, word), rights });

const MENUS: Record<AccountRole, MenuPage[]> = {
  CUSTOMER: [HOME, page('find', SEARCH, 'find'), page('saved', HEART, 'saved'), page('listings', SECTION_ICON.listings, 'myProperty'), ENQUIRIES, page('requirements', NOTE, 'needs'), AGREEMENTS, page('papers', BILL, 'papers'), page('loan', BANK, 'loan'), page('home-setup', SOFA, 'homeSetup'), PROMOTE, SETTINGS],
  BROKER: [HOME, page('customers', SECTION_ICON.customers, 'customers'), page('listings', SECTION_ICON.listings, 'listings'), page('enquiries', TALK, 'enquiries'), page('deals', ADD_ICON.deal, 'deals'), page('diary', DIARY, 'diary'), page('friends', ADD_ICON.customer, 'friends'), AGREEMENTS, REPORTS, page('profile', FACE, 'profile'), PROMOTE, PLAN, SETTINGS],
  BUILDER: [HOME, PROJECTS, ENQUIRIES, page('visits', ADD_ICON.visit, 'visits', 'ALL'), BROKERS, AGREEMENTS, COMPANY, page('team', ADD_ICON.member, 'team', 'MANAGER'), REPORTS, PROMOTE, PLAN, SETTINGS],
  DEVELOPER: [HOME, PROJECTS, page('land', LAND, 'land'), page('listings', SECTION_ICON.home, 'forSale'), ENQUIRIES, page('enquiries?of=investors', COIN, 'investors'), BROKERS, AGREEMENTS, COMPANY, REPORTS, PROMOTE, PLAN, SETTINGS],
  VENDOR: [HOME, ENQUIRIES, page('shop', ROLE_ICONS.vendor, 'shop'), page('services', TAG, 'services'), page('old-work', PICTURES, 'oldWork'), page('ratings', STAR, 'ratings'), AGREEMENTS, PROMOTE, PLAN, SETTINGS],
  SUPER_ADMIN: [HOME, page('approvals', SECTION_ICON.approvals, 'approvals'), page('members', SECTION_ICON.members, 'members'), page('listings', SECTION_ICON.listings, 'listings'), page('listings/check', CHECK, 'checks'), page('projects', SECTION_ICON.projects, 'projects'), page('tickets', SECTION_ICON.tickets, 'tickets'), page('complaints', FLAG, 'complaints'), page('follow-up', CALLS, 'followUp'), page('reviews', STAR, 'reviews'), AGREEMENTS, page('payments', COIN, 'payments'), page('banner', MEGAPHONE, 'banner'), page('featured', CROWN, 'featured'), page('events', ADD_ICON.visit, 'events'), page('own', SECTION_ICON.home, 'ownProperty'), page('switch-panel', SWAP, 'switchPanel'), page('reports', REPORT, 'reports'), SETTINGS],
  // Every staff role sees only the lines of its rights (Phase 9.1).
  STAFF: [HOME, staff('tickets', SECTION_ICON.tickets, 'tickets', 'tickets.work'), staff('complaints', FLAG, 'complaints', 'complaints.work'), staff('members', SECTION_ICON.members, 'members', 'members.view'), staff('follow-up', CALLS, 'followUp', 'outreach.work'), staff('listings', SECTION_ICON.listings, 'listings', ...LISTING_RIGHTS), staff('listings/check', CHECK, 'checks', 'listings.check'), staff('settings/phones', PHONE, 'phones', 'members.phone'), staff('settings/rera', BADGE, 'rera', 'verify.rera'), staff('settings/shops', ROLE_ICONS.vendor, 'shops', 'verify.vendor'), staff('locker', PAPER, 'projectPapers', 'verify.documents'), staff('settings/help', QUESTION, 'helpContent', 'content.help'), staff('payments', COIN, 'payments', 'finance.view'), staff('reports', REPORT, 'reports', ...REPORT_RIGHTS), SETTINGS],
};

/** Aangan's own property (Phase 10.9): what is up, who asks, and the agreements about it. */
const HOUSE: MenuPage[] = [{ ...HOME, icon: SECTION_ICON.listings, word: 'ownProperty' }, page('enquiries', TALK, 'enquiries'), AGREEMENTS, SETTINGS];

export function menuOf(member: { role: AccountRole; house?: boolean; team?: { role: string }; rights?: string[]; off?: OffList }): MenuPage[] {
  // What Super Admin switched off and hid has no line (Phase 10.5); "Coming soon" and a lock keep theirs.
  const all = (member.house ? HOUSE : MENUS[member.role]).filter(({ href }) => lookOfPage(member.off, href) !== 'HIDDEN').filter(({ rights }) => !rights || rights.some((right) => member.rights?.includes(right)));
  const place = member.team?.role;
  return place ? all.filter(({ team }) => team === 'ALL' || (team === 'MANAGER' && place === 'MANAGER')) : all;
}

/** The line of the page that is open: "/app/deals/7" belongs to "Deals"; a page without a line (Broker Network ...) to none. */
export function lineOf(menu: MenuPage[], path: string, of: string | null): MenuPage | undefined {
  const [special] = menu.filter(({ href }) => of !== null && href === `${path}?of=${of}`);
  return special ?? menu.find(({ href }) => href === path) ?? menu.find(({ href }) => href !== '/app' && path.startsWith(`${href}/`));
}
