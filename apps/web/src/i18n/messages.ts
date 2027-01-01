import type { Locale } from './config';
import { en, type Messages } from './en';
import { gu } from './gu';
import { hi } from './hi';

export type { Messages };

// Used on the server only: the page gets the texts of one language, not all three.
export const MESSAGES: Record<Locale, Messages> = { en, hi, gu };

/** Texts of the panels: about half of all. The website, the login and the registration load faster without them (Phase 4.6; messages.spec.ts keeps them apart). */
export const PANEL_TEXTS: readonly string[] = ['bill', 'payments', 'ownTexts', 'branding', 'dash', 'settings', 'policyEdit', 'tables', 'control', 'demo', 'security', 'team', 'activity', 'staff', 'phones', 'rera', 'lists', 'consent', 'listings', 'loginSet', 'watch', 'switches', 'emergency', 'privateData', 'agreementRules', 'supportRules', 'bannedWords', 'reviews', 'own', 'settingsFile', 'download', 'featureOff', 'maps', 'switchPanel', 'lockScreen', 'reset', 'session', 'design', 'records', 'agreement', 'help', 'diary', 'brokerHome', 'brokerReport', 'brokerPlan', 'builderHome', 'builderReport', 'builderPlan', 'developerHome', 'developerPlan', 'lands', 'projectMoney', 'locker', 'partner', 'summary', 'myShop', 'vendorHome', 'vendorPlan', 'myRatings', 'shopBadge', 'myServices', 'askedShops', 'claims', 'banners', 'events', 'featured', 'brokerProfile', 'myCompany', 'myTeam', 'lead', 'projects', 'sales', 'panelMenu', 'staffPanel', 'support', 'tickets', 'care', 'memberHelp', 'look', 'listingHelp', 'checks', 'paperRoom', 'complaints', 'followUp', 'helpContent', 'supportReport', 'staffToday', 'ticketAgreement', 'news', 'newsSwitch', 'memberControl', 'deletions', 'myData', 'deal', 'network', 'book', 'search', 'plans', 'paySet', 'pay', 'promote', 'pagination', 'empty'] satisfies (keyof Messages)[];

export const publicTexts = (texts: Messages): Messages => Object.fromEntries(Object.entries(texts).filter(([part]) => !PANEL_TEXTS.includes(part))) as unknown as Messages;
