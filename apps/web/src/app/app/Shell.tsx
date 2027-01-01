'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { BackToTop } from '../../components/BackToTop';
import { BrandLogo } from '../../components/BrandLogo';
import { Icon, ICON } from '../../components/icons';
import { LanguageSwitch } from '../../components/LanguageSwitch';
import { OneLineText } from '../../components/OneLine';
import { usePreferences } from '../../components/PreferencesProvider';
import { ThemeToggle } from '../../components/ThemeToggle';
import { useToast } from '../../components/Toast';
import { fill } from '../../i18n/config';
import { useKeyboard } from '../../lib/keyboard';
import { hiddenLinks, lookOfPage } from '../../lib/features';
import { lineOf, menuOf, type MenuWord } from '../../lib/panel-menu';
import { ADD_ICON, type AddItemId, initials, panelOf, SECTION_ICON, sectionPath, type SectionId } from '../../lib/panel-nav';
import { useBackCloses } from '../../lib/unfinished';
import { useScrollLock } from '../../lib/useScrollLock';
import { DayScene, type Greeting, greetingAt } from './DayScene';
import { BackArrow } from './BackArrow';
import { useBookNumber } from './_customers/useBookNumber';
import { useLeadNumbers } from './_leads/useLeadNumbers';
import { useEnquiryNumbers } from './_enquiry/useEnquiryNumbers';
import { Bell } from './_news/Bell';
import { NewsStrip } from './_news/NewsStrip';
import { useNews } from './_news/useNews';
import { HelpButton } from './_support/HelpButton';
import { asksSupport } from './_support/MembersOnly';
import { OffPill } from './FeatureOff';
import { onlyLooks, useMember } from './member-context';
import styles from './Shell.module.css';
import { useLogout } from './useLogout';

const HOUSE = ['M5 12l-2 0l9-9l9 9l-2 0', 'M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7'];
const LOGOUT = 'M14 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2v-2M9 12h12l-3-3M18 15l3-3';
const GLOBE = 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M3.6 9h16.8M3.6 15h16.8M11.5 3a17 17 0 0 0 0 18M12.5 3a17 17 0 0 1 0 18';
const PERSON = 'M8 7a4 4 0 1 0 8 0a4 4 0 0 0-8 0M6 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2';
const MENU_LINES = 'M4 6h16M4 12h16M4 18h16';
const PLUS = 'M12 5v14M5 12h14';
/** Help of a customer (Phase 3.8), and where the things of his Plus are added. */
const HELP_PAGES = ['requirements', 'loan', 'papers', 'friends'] as const;
/** Agreements (Phase 3.9): of a customer and of a broker. */
const AGREEMENT_PAGES = ['agreements', 'with-broker', 'add-for', 'given'] as const;
/** The customers of a builder's company stand in "Enquiries" (Phase 6.5). */
const BUILDER_ADD: Partial<Record<AddItemId, string>> = { customer: '/app/enquiries/add', visit: '/app/enquiries?for=visit' };
const ADD_PAGE: Partial<Record<AddItemId, string>> = { listing: '/app/listings/add', customer: '/app/customers/add', visit: '/app/customers?for=visit', deal: '/app/deals', requirement: '/app/requirements/add', project: '/app/projects/add', unit: '/app/projects?for=units', service: '/app/services?add=1' };
/** Pages with white cards on a quiet grey page (locked photos of 22 Dec). */
const SOFT_PAGES = ['/app/members', '/app/approvals', '/app/search', '/app/settings/demo', '/app/settings/team', '/app/settings/activity', '/app/settings/staff', '/app/settings/phones', '/app/settings/rera', '/app/settings/shops', '/app/settings/locker', '/app/todo', '/app/switch-panel'];
/** Super Admin's listings: a page and one listing. */
const LISTINGS = /^\/app\/listings(\/|$)/;

/** As high as the house and its name. */
const HIGH = 36;
function Logo({ size = 20 }: { size?: number }) {
  return (
    <span className={styles.logo}>
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {HOUSE.map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
    </span>
  );
}

/** Between the name and "Log out": a long menu scrolls in here, so that both buttons below it are always there. The line of the open page is in sight. */
function MenuRoom({ children }: { children: ReactNode }) {
  const room = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  useLayoutEffect(() => {
    const box = room.current;
    const line = box?.querySelector<HTMLElement>('[aria-current]');
    if (!box || !line) return;
    const [top, end] = [line.offsetTop - box.offsetTop, line.offsetTop - box.offsetTop + line.offsetHeight];
    if (top < box.scrollTop || end > box.scrollTop + box.clientHeight) box.scrollTop = top - box.clientHeight / 2;
  }, [pathname]);
  return (
    <div ref={room} className={styles.menuRoom}>
      {children}
    </div>
  );
}

/**
 * The panel of every role (Common p3-4): side menu on a computer, header + 5-tab bottom bar + drawer on a phone, with
 * the locked colours, sizes and menus. Demo members see "Free trial: N days left" (V5-22).
 */
export function Shell({ children }: { children: ReactNode }) {
  const member = useMember();
  const { messages, brand } = usePreferences();
  const t = messages.panel;
  const pathname = usePathname();
  const toast = useToast();
  const [profileOpen, setProfileOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { logout, leaving } = useLogout();
  const [greeting, setGreeting] = useState<Greeting>('morning');
  const profileRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const [barHeight, setBarHeight] = useState<number>();

  useKeyboard();

  const def = panelOf(member);
  const current: SectionId = (def.nav.find((id) => id !== 'home' && pathname.startsWith(sectionPath(id))) ?? 'home') as SectionId;
  const onPlan = /^\/app\/plan(\/|$)/.test(pathname);
  /** A member pays for a plan (Phase 11.4). */
  const payPage = onPlan && pathname !== '/app/plan' ? messages.pay : undefined;
  const onAccount = pathname === '/app/account';
  const onSearch = pathname === '/app/search';
  const onTodo = pathname === '/app/todo';
  const onSwitch = pathname === '/app/switch-panel';
  const onBanner = pathname === '/app/banner';
  // What Super Admin puts on the website (Phase 10.13).
  const ofSite = pathname === '/app/events' ? messages.events : pathname === '/app/featured' ? messages.featured : undefined;
  /** Aangan's own property (Phase 10.9): Super Admin's page of it, and the pages while he works as Aangan. */
  const house = member.house === true;
  const onOwn = pathname === '/app/own';
  const housePage = !house ? undefined : pathname === '/app' || pathname === '/app/listings' ? messages.own : pathname === '/app/listings/to-network' ? { title: messages.own.toNetwork[0] ?? '', sub: messages.own.toNetwork[1] ?? '' } : pathname === '/app/listings/to-broker' ? { title: messages.own.toBroker[0] ?? '', sub: messages.own.toBroker[1] ?? '' } : /^\/app\/listings\/[^/]+$/.test(pathname) && pathname !== '/app/listings/add' ? { title: messages.own.title, sub: messages.own.sub } : undefined;
  const customer = member.role === 'CUSTOMER';
  const superAdmin = member.role === 'SUPER_ADMIN';
  const staff = member.role === 'STAFF';
  const onListings = superAdmin && LISTINGS.test(pathname);
  const onProjects = superAdmin && /^\/app\/projects(\/|$)/.test(pathname);
  const onFind = /^\/app\/find(\/|$)/.test(pathname);
  const onSaved = pathname === '/app/saved';
  const helpPage = customer ? HELP_PAGES.find((page) => pathname === `/app/${page}` || pathname.startsWith(`/app/${page}/`)) : undefined;
  const broker = member.role === 'BROKER';
  /** Of a builder's company only the owner signs (Phase 6.6). */
  const signs = member.role === 'BUILDER' && !member.team;
  const vendor = member.role === 'VENDOR';
  const agreementPage = customer || broker || signs || vendor ? AGREEMENT_PAGES.find((page) => (customer || broker || page === 'agreements') && (pathname === `/app/${page}` || pathname.startsWith(`/app/${page}/`))) : undefined;
  /** A broker gives it to another broker, an owner to one of them. */
  const pageWords = agreementPage && (pathname.startsWith('/app/add-for/') ? messages.agreement.offer.page : broker && agreementPage === 'with-broker' ? messages.agreement.b2b.page : agreementPage === 'agreements' && (signs || vendor) ? [messages.agreement.pages.agreements[0], messages.agreement.work.list[vendor ? 'VENDOR' : 'BUILDER']] : messages.agreement.pages[agreementPage]);
  const oneAgreement = agreementPage === 'agreements' && pathname !== '/app/agreements';
  /** Enquiries of a broker: not a tab of his bottom bar. */
  const onAsked = broker && pathname === '/app/enquiries';
  /** Pages of a broker (Part 5). */
  const brokerPages: Record<string, { title: string; sub: string }> = { profile: messages.brokerProfile, deals: messages.deal, diary: messages.diary, reports: messages.brokerReport, plan: { title: messages.brokerPlan.title, sub: t.sub.plan }, friends: { title: messages.help.friendsOfBroker.page[0] ?? '', sub: messages.help.friendsOfBroker.page[1] ?? '' }, network: pathname.startsWith('/app/network/put') ? { title: messages.network.put, sub: messages.network.form.fixedShort } : messages.network };
  const builder = member.role === 'BUILDER';
  /** Pages of a builder (Part 6). */
  const onProjectAdd = /^\/app\/projects\/(add|[^/]+\/edit)$/.test(pathname);
  const onMoney = /^\/app\/projects\/[^/]+\/money$/.test(pathname);
  const onLocker = /^\/app\/projects\/[^/]+\/locker$/.test(pathname);
  /** Who wants to see the papers of a project (Phase 7.6): every role that is not Aangan. */
  const lockerPage = /^\/app\/locker(\/|$)/.test(pathname) ? (pathname === '/app/locker' ? { title: messages.locker.ask.list, sub: messages.locker.ask.listSub } : messages.locker.ask) : undefined;
  /** Who asked a developer to invest or to build together (Phase 7.7). */
  const partnerPage = pathname === '/app/partners' ? { title: messages.partner.list, sub: messages.partner.listSub } : /^\/app\/invest\/./.test(pathname) ? { title: messages.partner.ask.INVEST.title, sub: messages.partner.sub } : /^\/app\/partner\/./.test(pathname) ? { title: messages.partner.ask.LAND.title, sub: messages.partner.sub } : undefined;
  /** The shops a broker or a builder asked (Phase 8.9). */
  const askedPage = pathname === '/app/enquiries/asked' ? messages.askedShops : pathname.startsWith('/app/enquiries/asked/') ? { title: messages.enquiry.one, sub: messages.enquiry.oneSub } : undefined;
  const { units } = messages.projects;
  const onUnits = /^\/app\/projects\/[^/]+\/units(\/add)?$/.test(pathname);
  const builderPages: Record<string, { title: string; sub: string }> = { company: messages.myCompany, team: messages.myTeam, reports: messages.builderReport, plan: { title: messages.brokerPlan.title, sub: signs ? t.sub.plan : messages.builderPlan.teamPage }, ...(signs && { brokers: messages.sales }), visits: { title: messages.lead.visits, sub: messages.lead.visitsSub }, enquiries: pathname === '/app/enquiries' ? { title: t.title.enquiries, sub: onlyLooks(member) ? messages.lead.subSales : messages.lead.sub } : pathname.endsWith('/add') ? { title: messages.lead.add, sub: messages.lead.addSub } : { title: messages.book.customer, sub: messages.lead.onlyTeam }, projects: signs && /^\/app\/projects\/[^/]+\/brokers$/.test(pathname) ? { title: messages.agreement.share.page[0] ?? '', sub: messages.agreement.share.page[1] ?? '' } : signs && /^\/app\/projects\/[^/]+\/vendors$/.test(pathname) ? { title: messages.agreement.work.page[0] ?? '', sub: messages.agreement.work.page[1] ?? '' } : signs && /^\/app\/projects\/[^/]+\/open$/.test(pathname) ? { title: messages.sales.all.page[0] ?? '', sub: messages.sales.all.page[1] ?? '' } : onUnits ? (pathname.endsWith('/add') ? { title: units.add, sub: units.addSub } : units) : onProjectAdd ? { title: messages.projects.add, sub: messages.projects.addSub } : messages.projects };
  const onAdd = /^\/app\/listings\/(add|[^/]+\/edit)$/.test(pathname);
  const developer = member.role === 'DEVELOPER';
  const { lands, developerHome: trade } = messages;
  const asPage = ([title = '', sub = '']: readonly string[]) => ({ title, sub });
  const landPage = pathname === '/app/land' ? lands : pathname.endsWith('/add') ? { title: lands.add, sub: lands.addSub } : pathname.endsWith('/edit') ? { title: lands.changeTitle, sub: lands.changeSub } : { title: lands.one, sub: lands.sub };
  /** Pages of a developer (Part 7). */
  const developerPages: Record<string, { title: string; sub: string }> = { company: messages.myCompany, brokers: messages.sales, 'with-broker': asPage(messages.agreement.pages['with-broker']), reports: messages.brokerReport, plan: { title: messages.brokerPlan.title, sub: t.sub.plan }, listings: onAdd ? { title: trade.sellAdd, sub: messages.property.addSub } : asPage(trade.sell), ...(/^\/app\/find\/(projects|vendors)\//.test(pathname) ? {} : { find: pathname === '/app/find' ? asPage(trade.find) : { title: lands.one, sub: trade.find[1] ?? '' } }), saved: asPage(trade.saved), requirements: pathname === '/app/requirements' ? asPage(trade.needs) : { title: pathname.endsWith('/add') ? messages.help.need.add : messages.help.need.change, sub: trade.needs[0] ?? '' }, agreements: pathname === '/app/agreements' ? asPage(trade.agreements) : { title: messages.agreement.one, sub: messages.agreement.oneSub }, land: landPage, projects: /^\/app\/projects\/[^/]+\/brokers$/.test(pathname) ? asPage(messages.agreement.share.page) : /^\/app\/projects\/[^/]+\/vendors$/.test(pathname) ? asPage(messages.agreement.work.page) : /^\/app\/projects\/[^/]+\/open$/.test(pathname) ? asPage(messages.sales.all.page) : onMoney ? messages.projectMoney : onLocker ? messages.locker : /^\/app\/projects\/[^/]+\/summary$/.test(pathname) ? messages.summary : onUnits ? (pathname.endsWith('/add') ? { title: messages.projects.plots.addPage, sub: messages.projects.plots.addSub } : messages.projects.plots) : onProjectAdd ? { title: messages.projects.add, sub: messages.projects.addSub } : { title: messages.projects.title, sub: messages.projects.developer.sub }, enquiries: { title: pathname === '/app/enquiries' ? t.title.enquiries : messages.enquiry.one, sub: pathname.startsWith('/app/enquiries/land/') ? messages.enquiry.oneSub : pathname === '/app/enquiries' ? trade.askedSub : messages.lead.alone.sub } };
  /** Pages of a vendor (Part 8). */
  const vendorPages: Record<string, { title: string; sub: string }> = { shop: messages.myShop, services: messages.myServices, 'old-work': { title: messages.myServices.work, sub: messages.myServices.workSub }, ratings: messages.myRatings, plan: { title: messages.brokerPlan.title, sub: t.sub.plan } };
  /** Help and tickets (Phase 9.2): the same for every member. */
  const supported = asksSupport(member.role) && !house;
  const supportPage = !supported ? undefined : pathname === '/app/help' ? { title: messages.support.title, sub: messages.support.sub } : pathname === '/app/my-tickets' ? { title: messages.support.mine, sub: messages.support.mineSub } : pathname.startsWith('/app/my-tickets/') ? { title: messages.support.one, sub: messages.support.oneSub } : undefined;
  /** Work of the support team (Part 9): the same page for staff with the right and Super Admin. */
  const teamPage = !staff && !superAdmin ? undefined : pathname === '/app/tickets' ? { title: t.title.tickets, sub: t.sub.tickets } : /^\/app\/tickets\/[^/]+\/./.test(pathname) ? { title: messages.ticketAgreement.page, sub: messages.ticketAgreement.pageSub } : pathname.startsWith('/app/tickets/') ? { title: messages.tickets.one, sub: messages.tickets.oneSub } : pathname === '/app/payments' ? messages.payments : pathname.startsWith('/app/payments/') ? { title: messages.payments.one, sub: messages.payments.oneSub }: pathname === '/app/follow-up' ? messages.followUp : pathname === '/app/reports' ? messages.supportReport : pathname === '/app/reviews' && superAdmin ? messages.reviews : pathname === '/app/complaints' ? messages.complaints : pathname.startsWith('/app/complaints/') ? { title: messages.complaints.one, sub: messages.complaints.oneSub } : undefined;
  /** What staff do in a property, or for a member (Phase 9.7). */
  const h = messages.listingHelp;
  const helpedPage = pathname === '/app/listings/check' && (staff || superAdmin) ? messages.checks : !staff ? undefined : pathname === '/app/locker' ? messages.paperRoom : /^\/app\/members\/[^/]+\/add$/.test(pathname) ? { title: h.addFor, sub: h.forSub } : !LISTINGS.test(pathname) ? undefined : pathname.endsWith('/edit') ? { title: h.addFor, sub: h.forSub } : pathname.endsWith('/correct') ? { title: h.correct, sub: h.whatSub } : { title: messages.listings.title, sub: messages.listings.sub };
  /** Places on the website that a member pays for (Phase 11.9). */
  const promotePage = pathname === '/app/promote' ? messages.promote : undefined;
  const newsPage = pathname === '/app/notifications' ? messages.news : pathname === '/app/notifications/choose' ? { title: messages.news.choose, sub: messages.news.chooseSub } : undefined;
  const ownPage = (onOwn && superAdmin ? messages.own : undefined) ?? housePage ?? promotePage ?? newsPage ?? helpedPage ?? teamPage ?? supportPage ?? lockerPage ?? partnerPage ?? askedPage ?? payPage ?? (broker ? brokerPages : builder ? builderPages : developer ? developerPages : vendor ? vendorPages : customer ? { 'home-setup': { title: messages.homeSetup.title, sub: messages.homeSetup.sub } } : {})[pathname.split('/')[2] ?? ''];
  /** The records of all members. */
  const onRecords = superAdmin && /^\/app\/agreements(\/|$)/.test(pathname);
  const onNeed = helpPage === 'requirements' && pathname !== '/app/requirements';
  /** A page that no tab of the bottom bar stands for. */
  const offMenu = (house ? pathname !== '/app' : ownPage !== undefined && !((builder || developer) && /^\/app\/(projects|enquiries)/.test(pathname)) && !(vendor && current === 'services')) || agreementPage !== undefined || (broker && pathname.startsWith('/app/enquiries')) || helpPage !== undefined || onFind || onSaved || onPlan || onAccount || onSearch || onTodo || onListings || onProjects || onRecords || onSwitch || onBanner || ofSite !== undefined;
  const onEnquiry = (customer || broker || vendor) && /^\/app\/enquiries\/./.test(pathname);
  const numbers = useEnquiryNumbers(customer || broker || vendor);
  const leads = useLeadNumbers(builder || developer);
  const { today } = useBookNumber(broker && !house);
  const news = useNews(!member.look && !house);
  /** One customer, deal, contact or private property of a broker, or the form for one (Phase 5.3 to 5.5). */
  const bookPage = !broker
    ? undefined
    : /^\/app\/customers\/./.test(pathname)
      ? pathname.endsWith('/send')
        ? messages.agreement.need.page
        : messages.book[pathname.endsWith('/add') ? 'add' : pathname.endsWith('/edit') ? 'change' : 'customer']
      : /^\/app\/deals\/(?!commission$|calculator$)./.test(pathname)
        ? messages.deal[pathname.endsWith('/add') ? 'add' : pathname.endsWith('/edit') ? 'change' : 'one']
        : /^\/app\/diary\/contacts\/./.test(pathname)
          ? messages.diary[pathname.endsWith('/import') ? 'import' : 'contact']
          : /^\/app\/diary\/property\/./.test(pathname)
            ? messages.diary[pathname.endsWith('/add') ? 'propertyAdd' : pathname.endsWith('/edit') ? 'propertyChange' : 'propertyOne']
            : undefined;
  /** So many things wait on this page: a small number at its icon in the bar. */
  const waiting = (id: SectionId) => (id === 'enquiries' && leads ? leads.waiting + Object.values(leads.others ?? {}).reduce((a, b) => a + b, 0) : id === 'enquiries' && numbers ? (numbers.in ?? 0) + (numbers.out ?? 0) : id === 'customers' ? today + (numbers?.in ?? 0) : 0);
  const soft = SOFT_PAGES.includes(pathname) || builder || developer || (vendor && (pathname === '/app' || pathname.startsWith('/app/enquiries'))) || ownPage !== undefined || agreementPage !== undefined || (broker && (onFind || pathname === '/app' || pathname.startsWith('/app/customers') || pathname.startsWith('/app/enquiries') || pathname.startsWith('/app/listings'))) || (staff && pathname === '/app') || (superAdmin && (pathname === '/app' || onListings || onProjects || onRecords || onBanner || ofSite !== undefined)) || (customer && (pathname === '/app' || pathname.startsWith('/app/enquiries') || onFind || onSaved || onPlan || helpPage !== undefined || pathname.startsWith('/app/listings')));
  // Super Admin's own pages under Settings.
  // Super Admin's own setting pages: /app/settings/<name>.
  const adminPages: Record<string, { title: string; sub: string }> = { policy: messages.policyEdit, demo: messages.demo, plans: messages.plans, payment: messages.paySet, security: messages.security, team: messages.team, activity: messages.activity, staff: messages.staff, phones: messages.phones, rera: messages.rera, shops: messages.shopBadge, help: messages.helpContent, lists: messages.lists, locker: messages.locker.admin, listings: { title: messages.listings.title, sub: messages.listings.limitTitle }, map: { title: messages.maps.title, sub: messages.maps.which }, news: messages.newsSwitch, branding: messages.branding, website: messages.ownTexts.website, texts: messages.ownTexts.app, messages: { title: messages.ownTexts.messages, sub: messages.ownTexts.messagesSub }, login: messages.loginSet, watch: messages.watch, features: messages.switches, emergency: messages.emergency, 'broker-data': messages.privateData, agreements: messages.agreementRules, support: messages.supportRules, words: messages.bannedWords, file: messages.settingsFile, download: messages.download, deletions: messages.deletions };
  // One plan of a role to change: whose it is stands above it (Phase 11.1).
  const planRole = /^\/app\/settings\/plans\/([a-z]+)\//.exec(pathname)?.[1]?.toUpperCase();
  const adminPage = planRole ? { title: messages.plans.changeOne, sub: (t.role as Record<string, string>)[planRole] ?? '' } : pathname.startsWith('/app/settings/') ? adminPages[pathname.split('/')[3] ?? ''] : undefined;
  const title = bookPage ?? (ownPage ? ownPage.title : onPlan ? t.title.plan : onAccount ? t.title.account : onSearch ? messages.search.title : onTodo ? messages.dash.todo : onSwitch ? messages.switchPanel.title : onBanner ? messages.banners.title : ofSite ? ofSite.title : onRecords ? (pathname === '/app/agreements' ? messages.records.title : messages.agreement.one) : onListings ? messages.listings.title : onProjects ? (onMoney ? messages.projectMoney.title : onLocker ? messages.locker.title : messages.projects.admin.title) : onFind ? (pathname === '/app/find' ? messages.find.title : pathname.startsWith('/app/find/projects/') ? messages.lead.project : pathname.startsWith('/app/find/vendors/') ? messages.enquiry.ofShop.owner : messages.find.one) : onSaved ? messages.find.savedTitle : oneAgreement ? messages.agreement.one : pageWords ? pageWords[0] : onAsked ? t.title.enquiries : onEnquiry ? messages.enquiry.one : onNeed ? (pathname.endsWith('/add') ? messages.help.need.add : messages.help.need.change) : helpPage ? messages.help.pages[helpPage][0] : onAdd ? messages.property.add : adminPage ? adminPage.title : t.title[current]);
  const sub = bookPage ? (pathname.endsWith('/send') ? messages.agreement.b2b.page[1] : messages.book.onlyYou) : ownPage ? ownPage.sub : onPlan ? (customer ? messages.help.plan[1] : t.sub.plan) : onAccount ? t.sub.account : onSearch ? messages.search.sub : onTodo ? messages.dash.todoSub : onSwitch ? messages.switchPanel.sub : onBanner ? messages.banners.sub : ofSite ? ofSite.sub : onRecords ? (pathname === '/app/agreements' ? messages.records.sub : messages.records.oneSub) : onListings ? messages.listings.sub : onProjects ? (onMoney ? messages.projectMoney.ofMember : onLocker ? messages.locker.sub : messages.projects.admin.sub) : onFind ? (pathname.startsWith('/app/find/vendors/') ? messages.enquiry.ofShop.pageSub : messages.find.sub) : onSaved ? messages.find.savedSub : oneAgreement ? messages.agreement.oneSub : pageWords ? pageWords[1] : onAsked ? t.sub.enquiries : onEnquiry ? messages.enquiry.oneSub : helpPage ? messages.help.pages[helpPage][1] : onAdd ? messages.property.addSub : adminPage ? adminPage.sub : current === 'home' ? `${t.greet[greeting]}, ${member.fullName}` : t.sub[current as Exclude<SectionId, 'home'>];
  const roleLabel = house ? messages.own.role : member.team && member.team.role !== 'OUT' ? messages.myTeam.roles[member.team.role] : t.role[member.role];

  useEffect(() => {
    const look = () => setGreeting(greetingAt(new Date().getHours()));
    look();
    // The panel can stay open for hours: the greeting follows the clock.
    const timer = window.setInterval(look, 60_000);
    return () => window.clearInterval(timer);
  }, []);
  // Phone: the bottom bar is fixed to the screen, so the page keeps free room as high as the bar (text size, back to top).
  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!bar || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      setBarHeight(bar.offsetHeight);
      // Messages at the bottom of the screen stand above the bar (Toast).
      document.documentElement.style.setProperty('--barRoom', `${bar.offsetHeight}px`);
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(bar);
    return () => {
      watch.disconnect();
      document.documentElement.style.removeProperty('--barRoom');
    };
  }, []);
  useEffect(() => {
    setProfileOpen(false);
    setAddOpen(false);
    setDrawerOpen(false);
  }, [pathname]);

  // Profile menu: closes on an outside tap, Escape and scroll (as in the locked UI).
  useEffect(() => {
    if (!profileOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!profileRef.current?.contains(e.target as Node)) setProfileOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setProfileOpen(false);
    const onScroll = () => setProfileOpen(false);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll);
    };
  }, [profileOpen]);

  // Add sheet / drawer: page behind does not scroll; Escape and Back close only it.
  useScrollLock(addOpen || drawerOpen);
  useBackCloses(addOpen || drawerOpen, () => {
    setAddOpen(false);
    setDrawerOpen(false);
  });
  useEffect(() => {
    if (!addOpen && !drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAddOpen(false);
        setDrawerOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [addOpen, drawerOpen]);

  const soon = () => {
    setAddOpen(false);
    toast(messages.common.comingSoon);
  };

  const label = (id: SectionId) => (id === 'home' ? t.homeLabel : t.title[id]);
  const demo = member.status === 'DEMO' ? member.demo : null;
  // The last days of a plan (V5-22; Phase 11.8): in the same place as the days of the demo. In a team only the owner pays.
  const ending = !demo && !member.team && member.status === 'ACTIVE' ? member.planDaysLeft : undefined;
  const planLeft = ending === 1 ? t.planLeftOne : fill(t.planLeft, { n: ending ?? 0 });

  const who = (compact: boolean, chip: boolean) => (
    <div className={`${styles.who} ${compact ? styles.whoCompact : ''}`}>
      <div className={styles.avatarBig}>{initials(member.fullName)}</div>
      <div className={styles.whoText}>
        <p className={styles.whoName}>{member.fullName}</p>
        {/* A test account (Switch panel) has none. */}
        <OneLineText className={styles.whoEmail}>{member.email || (house ? messages.own.role : messages.switchPanel.account)}</OneLineText>
        {chip ? <span className={styles.roleChip}>{roleLabel}</span> : null}
      </div>
    </div>
  );

  /** So many wait behind this line; a broker's own enquiries have their line now, the bar has them at his customers. */
  const inMenu = (word: MenuWord) => (word === 'customers' ? today : word === 'enquiries' ? (broker ? (numbers?.in ?? 0) : waiting('enquiries')) : word === 'investors' ? (leads?.others?.INVEST ?? 0) : 0);
  const menu = menuOf(member);
  const addPage = (id: AddItemId) => (builder ? (BUILDER_ADD[id] ?? ADD_PAGE[id]) : customer || broker || developer || vendor ? ADD_PAGE[id] : id === 'ticket' ? '/app/tickets?add=1' : undefined);
  // What is switched off and hidden (Phase 10.5) is not in the bar and not behind its Plus; a lock or "Coming soon" stands on the page itself.
  const nav = def.nav.filter((id) => lookOfPage(member.off, sectionPath(id)) !== 'HIDDEN');
  const adds = def.add.filter((id) => lookOfPage(member.off, addPage(id) ?? '') !== 'HIDDEN');
  const hidden = hiddenLinks(member.off);
  const line = lineOf(menu, pathname, useSearchParams().get('of'));
  const menuLinks = (
    <nav className={styles.menu} aria-label={t.sideMenu}>
      {menu.map((page) => (
        <Link key={page.href} href={page.href} prefetch={false} className={styles.menuItem} aria-current={line === page ? 'page' : undefined}>
          <span className={styles.menuIcon}>
            <Icon path={page.icon} size={19} strokeWidth={1.9} />
          </span>
          <span className={styles.menuLabel}>{messages.panelMenu[page.word]}</span>
          {lookOfPage(member.off, page.href) ? <OffPill look={lookOfPage(member.off, page.href)!} /> : inMenu(page.word) > 0 ? <span className={styles.menuCount}>{inMenu(page.word)}</span> : null}
          <Icon path={ICON.chevronRight} size={16} className={styles.chev} />
        </Link>
      ))}
    </nav>
  );

  const trialCard = demo ? (
    <div className={styles.trial}>
      <div className={styles.trialTop}>
        <p className={styles.trialText}>{fill(t.trial, { n: demo.daysLeft })}</p>
        <span className={styles.trialCount}>
          {demo.daysLeft}/{demo.totalDays}
        </span>
      </div>
      <div className={styles.trialBar}>
        <div className={styles.trialFill} style={{ width: `${Math.round((demo.daysLeft / demo.totalDays) * 100)}%` }} />
      </div>
      <Link href="/app/plan" className={styles.plansButton}>
        {t.plans}
      </Link>
    </div>
  ) : ending ? (
    <div className={styles.trial}>
      <div className={styles.trialTop}>
        <p className={styles.trialText}>{planLeft}</p>
      </div>
      <Link href="/app/plan" className={styles.plansButton}>
        {t.renew}
      </Link>
    </div>
  ) : null;

  // Every role, also a customer (owner rule 26/12/2026).
  const websiteLink = (
    <Link href="/" prefetch={false} className={styles.website}>
      <Icon path={GLOBE} size={20} strokeWidth={1.9} />
      {t.website}
    </Link>
  );
  const logoutButton = (
    <button type="button" className={styles.logout} onClick={logout} disabled={leaving}>
      <Icon path={LOGOUT} size={20} strokeWidth={1.9} />
      {messages.session.logout}
    </button>
  );

  // Icons only (owner, 24/12/2026); the name stays for screen readers.
  /** Staff have the first pages of their own menu in the bar: which ones depends on the rights (Phase 9.1). */
  const staffTabs = staff ? menu.filter(({ rights }) => rights).slice(0, def.add.length ? 2 : 3) : house ? menu.slice(1, 3) : null;
  const staffTab = (page: (typeof menu)[number]) => (
    <Link key={page.href} href={page.href} prefetch={false} className={styles.tab} aria-label={messages.panelMenu[page.word]} aria-current={line === page ? 'page' : undefined}>
      <span className={styles.tabMark}>
        <Icon path={page.icon} size={24} strokeWidth={1.9} />
        {inMenu(page.word) > 0 ? <span className={styles.tabCount}>{inMenu(page.word) > 99 ? '99+' : inMenu(page.word)}</span> : null}
      </span>
    </Link>
  );
  const bottomTab = (id: SectionId) => (
    <Link key={id} href={sectionPath(id)} className={styles.tab} aria-label={waiting(id) > 0 ? `${label(id)} (${waiting(id)})` : label(id)} aria-current={current === id && !offMenu ? 'page' : undefined}>
      <span className={styles.tabMark}>
        <Icon path={SECTION_ICON[id]} size={24} strokeWidth={1.9} />
        {waiting(id) > 0 ? <span className={styles.tabCount}>{waiting(id) > 99 ? '99+' : waiting(id)}</span> : null}
      </span>
    </Link>
  );

  return (
    <div className={styles.root} data-surface="panel">
      {hidden ? <style>{hidden}</style> : null}
      <aside className={styles.side}>
        <div className={styles.sideBrand}>
          <BrandLogo high={HIGH}>
            <Logo />
            <span className={styles.logoWord}>{brand.name}</span>
          </BrandLogo>
        </div>
        {who(false, false)}
        <MenuRoom>
          {menuLinks}
          {trialCard}
        </MenuRoom>
        {websiteLink}
        {logoutButton}
      </aside>

      <div className={soft ? `${styles.column} ${styles.columnSoft}` : styles.column}>
        <header className={styles.header}>
          <div className={styles.hdrLeft}>
            <BackArrow />
            <div>
              <p className={styles.hdrSub}>{sub}</p>
              <h1 className={styles.hdrTitle}>{title}</h1>
            </div>
            <span className={styles.divider} />
            <span className={styles.panelChip}>{roleLabel}</span>
            {demo ? (
              <Link href="/app/plan" className={styles.trialChip}>
                {fill(t.trial, { n: demo.daysLeft })}
              </Link>
            ) : ending ? (
              <Link href="/app/plan" className={styles.trialChip}>
                {planLeft}
              </Link>
            ) : null}
          </div>
          <div className={styles.hdrBrand}>
            <BrandLogo high={HIGH}>
              <Logo />
              <span className={styles.brandWord}>{brand.name}</span>
            </BrandLogo>
          </div>
          <div className={styles.hdrRight} ref={profileRef}>
            <LanguageSwitch size={40} />
            <ThemeToggle size={40} />
            {supported ? <HelpButton className={styles.webOnly} /> : null}
            {house ? null : <Bell unread={news?.unread ?? 0} />}
            <button type="button" className={styles.profileButton} aria-label={t.profile} aria-haspopup="menu" aria-expanded={profileOpen} onClick={() => setProfileOpen((v) => !v)}>
              <Icon path={PERSON} size={19} />
            </button>
            {profileOpen ? (
              <div role="menu" className={styles.profileMenu}>
                {who(true, true)}
                <Link href="/app/settings" role="menuitem" className={styles.profileItem}>
                  <span className={styles.profileIcon}>
                    <Icon path={SECTION_ICON.settings} size={18} strokeWidth={1.9} />
                  </span>
                  <span className={styles.menuLabel}>{t.title.settings}</span>
                  <Icon path={ICON.chevronRight} size={16} className={styles.chev} />
                </Link>
                <div className={styles.hr} />
                {house ? null : (
                  <>
                    <Link href="/app/account" role="menuitem" className={styles.profileItem}>
                      <span className={styles.profileIcon}>
                        <Icon path={PERSON} size={18} strokeWidth={1.9} />
                      </span>
                      <span className={styles.menuLabel}>{t.title.account}</span>
                      <Icon path={ICON.chevronRight} size={16} className={styles.chev} />
                    </Link>
                    <div className={styles.hr} />
                  </>
                )}
                <button type="button" role="menuitem" className={`${styles.profileItem} ${styles.profileLogout}`} onClick={logout} disabled={leaving}>
                  <span className={styles.profileIcon}>
                    <Icon path={LOGOUT} size={18} strokeWidth={1.9} />
                  </span>
                  {messages.session.logout}
                </button>
              </div>
            ) : null}
          </div>
        </header>

        <main className={styles.main}>
          <div className={styles.mobOnly}>
            {current === 'home' && !offMenu ? (
              // Locked phone Home of every role: a glass card with the initials, "Good morning", the name and the role (Panel-UI-LOCKED).
              // The sky at its right side follows the hour (owner, 24/12/2026).
              <div className={styles.hello}>
                <DayScene />
                <div className={styles.helloAvatar}>{initials(member.fullName)}</div>
                <div className={styles.helloText}>
                  <p className={styles.helloSub}>{t.greet[greeting]},</p>
                  <h1 className={styles.helloName}>{member.fullName}</h1>
                  <span className={styles.helloRole}>{roleLabel}</span>
                  {supported ? <HelpButton word className={styles.helloHelp} /> : null}
                </div>
              </div>
            ) : (
              <div className={styles.mobHead}>
                <BackArrow />
                <div>
                  <h1 className={styles.mobTitle}>{title}</h1>
                  <p className={styles.mobSub}>{sub}</p>
                </div>
                {supported ? <HelpButton className={styles.mobHelp} /> : null}
              </div>
            )}
            {demo ? (
              <Link href="/app/plan" className={styles.banner}>
                <span>{fill(t.trialBanner, { n: demo.daysLeft })}</span>
                <span className={styles.bannerCount}>
                  {demo.daysLeft}/{demo.totalDays}
                </span>
              </Link>
            ) : ending ? (
              <Link href="/app/plan" className={styles.banner}>
                <span>{planLeft}</span>
                <span className={styles.bannerCount}>{t.renew}</span>
              </Link>
            ) : null}
          </div>
          <div className={styles.content}>
            {pathname === '/app' && !member.test && !house ? <NewsStrip push={news?.key} /> : null}
            {children}
          </div>
        </main>
        <BackToTop />

        <div className={`${styles.bottomRoom} ${styles.mobOnly}`} style={{ height: barHeight }} aria-hidden="true" />
        <div ref={barRef} className={styles.bottom}>
          <nav className={`${styles.bnav} ${styles.bottomNav}`} aria-label={t.bottomMenu}>
            {nav.slice(0, staffTabs ? 1 : 2).map(bottomTab)}
            {staffTabs?.slice(0, 1).map(staffTab)}
            {adds.length ? (
              <button type="button" className={styles.tab} aria-label={t.addNew} onClick={() => setAddOpen(true)}>
                <span className={styles.diamond}>
                  <Icon path={PLUS} size={24} />
                </span>
              </button>
            ) : null}
            {staffTabs ? staffTabs.slice(1).map(staffTab) : nav.slice(2, 3).map(bottomTab)}
            <button type="button" className={styles.tab} aria-label={t.menu} onClick={() => setDrawerOpen(true)}>
              <span className={styles.tabMark}>
                <Icon path={MENU_LINES} size={24} strokeWidth={1.9} />
              </span>
            </button>
          </nav>
        </div>
      </div>

      {addOpen ? (
        <div className={`${styles.sheetWrap} ${styles.mobOnly}`}>
          <button type="button" className={styles.scrim} aria-label={messages.common.close} onClick={() => setAddOpen(false)} />
          <div role="dialog" aria-modal="true" aria-label={t.addNew} className={styles.sheet}>
            <div className={styles.grip} />
            <div className={styles.sheetHead}>
              <div>
                <p className={styles.sheetTitle}>{t.addNew}</p>
                <p className={styles.sheetSub}>{t.addSub}</p>
              </div>
              <button type="button" className={styles.closeRound} aria-label={messages.common.close} onClick={() => setAddOpen(false)}>
                <Icon path={ICON.close} size={18} strokeWidth={2.2} />
              </button>
            </div>
            <div className={styles.addGrid}>
              {adds.map((id) => {
                const [name, hint] = developer && id === 'listing' ? messages.developerHome.sell : t.items[id];
                const inside = (
                  <>
                    <span className={styles.addIcon}>
                      <Icon path={ADD_ICON[id]} size={20} strokeWidth={1.9} />
                    </span>
                    <span className={styles.addName}>{name}</span>
                    <span className={styles.addHint}>{hint}</span>
                  </>
                );
                // The other things that can be added are built in their own phase.
                const href = addPage(id);
                return href ? (
                  <Link key={id} href={href} className={styles.addItem}>
                    {inside}
                  </Link>
                ) : (
                  <button key={id} type="button" className={styles.addItem} onClick={soon}>
                    {inside}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}

      {drawerOpen ? (
        <div className={`${styles.drawerWrap} ${styles.mobOnly}`}>
          <div role="dialog" aria-modal="true" aria-label={t.menu} className={styles.drawer}>
            <div className={styles.drawerHead}>
              <div className={styles.sideBrand} style={{ padding: 0 }}>
                <BrandLogo high={HIGH}>
                  <Logo />
                  <span className={styles.logoWord}>{brand.name}</span>
                </BrandLogo>
              </div>
              <button type="button" className={styles.closeRound} aria-label={messages.common.close} onClick={() => setDrawerOpen(false)}>
                <Icon path={ICON.close} size={18} />
              </button>
            </div>
            {who(false, false)}
            <MenuRoom>
              {menuLinks}
              {trialCard}
            </MenuRoom>
            {websiteLink}
            {logoutButton}
          </div>
          <button type="button" className={styles.drawerScrim} aria-label={messages.common.close} onClick={() => setDrawerOpen(false)} />
        </div>
      ) : null}
    </div>
  );
}
