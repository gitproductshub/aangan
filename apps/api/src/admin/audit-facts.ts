import type { FeatureKey, PlanNumber, SiteFeatureKey } from '@aangan/validation';
import type { AuditAction } from '../audit/audit.js';
import { newsTitle } from '../news/news-texts.js';
import { EMERGENCIES, type EmergencyName, LIMIT_NAMES, type LimitName } from '../watch/gate.service.js';
import { MEMBER_ROLES } from './members.service.js';

/** The groups of the "Who changed what" page. */
export const AUDIT_GROUPS = ['members', 'listings', 'demo', 'settings', 'team', 'accounts', 'tickets', 'payments'] as const;
export type AuditGroup = (typeof AUDIT_GROUPS)[number];

/**
 * Where every action is shown (P1 Security "kisne kya badla"). null = not on the page: a login is not a change, and
 * "member.merged" is the other half of "member.merge". A new action does not compile until it has its place here.
 */
const GROUP: Record<AuditAction, AuditGroup | null> = {
  'auth.login': null,
  'auth.logout': null,
  'auth.logout_all': null,
  'admin.request': null,
  'auth.unlock': 'team',
  'auth.unlock_failed': 'team',
  'test.open': 'team',
  'test.close': 'team',
  'house.open': 'team',
  'house.close': 'team',
  'test.empty': 'team',
  'test.fill': 'team',
  'test.switch.change': 'settings',
  // A member with their own property: no change in Aangan's settings or in an account.
  'listing.send': null,
  'listing.reopen': null,
  'listing.remove': null,
  'listing.restore': null,
  'listing.price': null,
  'listing.available': null,
  'listing.deal': null,
  'listing.sold': null,
  'listing.renew': null,
  'listing.network': null,
  'listing.website': null,
  'listing.again': null,
  'listing.publish': null,
  'listing.unpublish': null,
  'project.send': null,
  'project.fill': null,
  'project.reopen': null,
  'project.remove': null,
  'project.restore': null,
  'unit.add': null,
  'unit.status': null,
  'unit.remove': null,
  'project.open': null,
  'project.fee_paid': null,
  'project.approve': 'listings',
  'project.reject': 'listings',
  'locker.open': 'accounts',
  'locker.refused': 'accounts',
  'locker.closed': 'accounts',
  'locker.look': 'accounts',
  'listing.approve': 'listings',
  'listing.reject': 'listings',
  'listing.owner': 'listings',
  'listing.reports_done': 'listings',
  'listing.correct': 'listings',
  'listing.not_double': 'listings',
  'listing.join': 'listings',
  'listing.photos_fine': 'listings',
  'listing.photo_remove': 'listings',
  'listing.photo_add': 'listings',
  'listing.hide': 'listings',
  'listing.show': 'listings',
  'listing.end': 'listings',
  'listing.help_add': 'listings',
  'listing.help_send': 'listings',
  'listing.help_give': 'listings',
  'listing.help_remove': 'listings',
  'listing.help_sold': 'listings',
  'listing.help_renew': 'listings',
  'listing.free_number.change': 'settings',
  'plan.change': 'settings',
  'place.change': 'settings',
  'ad.ask': 'settings',
  'ad.yes': 'settings',
  'ad.no': 'settings',
  'listing.video_minutes.change': 'settings',
  'listing.per_day.change': 'settings',
  'enquiry.per_day.change': 'settings',
  'member.merged': null,
  // His own data on his own phone: written down, shown to nobody.
  'broker.diary_export': null,
  'system.test_account_cleared': null,
  'auth.register': 'accounts',
  'account.profile_update': 'accounts',
  'broker.profile': 'accounts',
  'vendor.shop': 'accounts',
  'company.profile': 'accounts',
  'company.invite': 'accounts',
  'company.join': 'accounts',
  'company.role': 'accounts',
  'company.remove': 'accounts',
  'account.two_factor_on': 'accounts',
  'account.two_factor_off': 'accounts',
  'account.two_factor_replaced': 'accounts',
  'account.two_factor_backup_new': 'accounts',
  'account.data_export_request': 'accounts',
  'account.delete': 'accounts',
  'account.email_change': 'accounts',
  'security.account_locked': 'accounts',
  'member.approve': 'members',
  'member.reject': 'members',
  'member.suspend': 'members',
  'member.block': 'members',
  'member.restore': 'members',
  'member.hold_over': 'members',
  'member.add': 'members',
  'member.edit': 'members',
  'member.close': 'members',
  'member.open_closed': 'members',
  'member.forget': 'members',
  'member.data_ready': 'members',
  'account.data_download': 'accounts',
  'data.download': 'team',
  'listing.take_away': 'listings',
  'listing.bring_back': 'listings',
  'listing.forget': 'listings',
  'member.logout': 'members',
  'member.google_off': 'members',
  'member.free_days': 'members',
  'member.code_sent': 'members',
  'member.look': 'members',
  'member.look_private': 'members',
  'member.look_end': 'members',
  'member.two_factor_reset': 'members',
  'member.email_back': 'members',
  'member.email_free': 'members',
  'member.merge': 'members',
  'member.demo_give': 'demo',
  'member.demo_add': 'demo',
  'member.demo_less': 'demo',
  'member.demo_end': 'demo',
  'member.activate': 'demo',
  'member.phone_change': 'members',
  'member.phone_refuse': 'members',
  'member.phone_show': 'members',
  'member.note': 'members',
  'member.call': 'members',
  'member.rera_give': 'members',
  'member.rera_refuse': 'members',
  'member.rera_remove': 'members',
  'member.shop_give': 'members',
  'member.shop_refuse': 'members',
  'member.shop_remove': 'members',
  'ticket.answer': 'tickets',
  'ticket.note': 'tickets',
  'ticket.change': 'tickets',
  'ticket.assign': 'tickets',
  'ticket.add': 'tickets',
  'ticket.merge': 'tickets',
  'ticket.send_on': 'tickets',
  'ticket.featured': 'tickets',
  'ticket.agreement_ask': 'tickets',
  'ticket.agreement_yes': 'tickets',
  'ticket.agreement_no': 'tickets',
  'ticket.agreement_look': 'tickets',
  'ticket.phone_show': 'tickets',
  'complaint.add': 'tickets',
  'complaint.about': 'tickets',
  'complaint.send_on': 'tickets',
  'complaint.decide': 'tickets',
  'account.phone_ask': 'accounts',
  'account.phone_ask_back': 'accounts',
  'account.rera_ask': 'accounts',
  'account.rera_ask_back': 'accounts',
  'account.shop_ask': 'accounts',
  'account.shop_ask_back': 'accounts',
  'demo.apply_all': 'demo',
  'demo.invite_new': 'demo',
  'demo.invite_end': 'demo',
  'demo.config.change': 'demo',
  'news.kinds.change': 'settings',
  'agreement.days.change': 'settings',
  'agreement.line.change': 'settings',
  'agreement.kinds.change': 'settings',
  'broker.private.change': 'settings',
  'words.change': 'settings',
  'text.change': 'settings',
  'brand.publish': 'settings',
  'brand.back': 'settings',
  'site.home.change': 'settings',
  'review.show': 'accounts',
  'review.refuse': 'accounts',
  'support.time.change': 'settings',
  'support.answer.change': 'settings',
  'support.kinds.change': 'settings',
  'support.numbers.change': 'settings',
  'support.staff.change': 'settings',
  'limits.change': 'settings',
  'emergency.change': 'settings',
  'feature.change': 'settings',
  'feature.reset': 'settings',
  'feature.restore': 'settings',
  'payment.method.change': 'payments',
  'payment.upi.change': 'payments',
  'payment.keys.change': 'payments',
  'payment.sent': null,
  'payment.overdue': null,
  'payment.found': 'payments',
  'payment.not_found': 'payments',
  'payment.company': 'payments',
  'payment.keys.tested': 'payments',
  'connection.block': 'settings',
  'connection.open': 'settings',
  'security.captcha_provider.change': 'settings',
  'login.email_provider.change': 'settings',
  'map.provider.change': 'settings',
  'translation.provider.change': 'settings',
  'login.method.change': 'settings',
  'security.login_session.change': 'settings',
  'security.two_factor_roles.change': 'settings',
  'security.device_limits.change': 'settings',
  'policy.publish': 'settings',
  'list.add': 'settings',
  'list.change': 'settings',
  'list.remove': 'settings',
  'list.back': 'settings',
  'help.article_add': 'settings',
  'help.article_change': 'settings',
  'help.article_hide': 'settings',
  'help.article_show': 'settings',
  'help.reply_add': 'settings',
  'help.reply_change': 'settings',
  'help.reply_hide': 'settings',
  'help.reply_show': 'settings',
  'help.notice_add': 'settings',
  'help.notice_end': 'settings',
  'banner.add': 'settings',
  'banner.change': 'settings',
  'banner.photo': 'settings',
  'banner.on': 'settings',
  'banner.off': 'settings',
  'banner.order': 'settings',
  'banner.remove': 'settings',
  'banner.restore': 'settings',
  'event.add': 'settings',
  'event.change': 'settings',
  'event.photo': 'settings',
  'event.on': 'settings',
  'event.off': 'settings',
  'event.remove': 'settings',
  'event.restore': 'settings',
  'featured.add': 'settings',
  'featured.change': 'settings',
  'featured.end': 'settings',
  'featured.refuse': 'settings',
  'system.super_admin_created': 'team',
  'team.super_admin_add': 'team',
  'team.access_close': 'team',
  'team.access_open': 'team',
  'team.staff_add': 'team',
  'team.staff_role': 'team',
  'team.two_factor_reset': 'team',
  'staff_role.new': 'team',
  'staff_role.change': 'team',
};
const SHOWN = Object.entries(GROUP).filter(([, group]) => group !== null) as [AuditAction, AuditGroup][];

export const auditActions = (group?: AuditGroup): AuditAction[] => SHOWN.filter(([, g]) => !group || g === group).map(([action]) => action);

/** One thing that changed. The screen says it in words of its own language; `role` = only for this role. */
export interface AuditFact {
  what: 'payMethod' | 'upiId' | 'upiName' | 'payKeys' | 'bill' | 'state' | 'download' | 'lines' | 'agreement' | 'days' | 'twoFactor' | 'devices' | 'demoOn' | 'demoStart' | 'demoDays' | 'loginDays' | 'provider' | 'version' | 'uses' | 'members' | 'staffRole' | 'scope' | 'rightOn' | 'rightOff' | 'rera' | 'shop' | 'entry' | 'property' | 'owner' | 'freeListings' | 'plan' | 'planName' | 'planPrice' | 'paidPlace' | 'broker' | 'planDays' | 'planOn' | 'planHas' | 'planLacks' | `plan_${PlanNumber}` | 'videoMinutes' | 'listingsPerDay' | 'enquiriesPerDay' | 'switchPanel' | 'properties' | 'mapProvider' | 'banner' | 'event' | 'ticket' | 'ticketState' | 'ticketPerson' | 'ticketKind' | 'ticketPriority' | 'ticketSent' | 'talkKind' | 'talkResult' | 'price' | 'corrected' | 'project' | 'paper' | 'complaint' | 'complaintEnd' | 'words' | 'newsOn' | 'newsOff' | 'answerDays' | 'aanganLine' | 'kindOn' | 'kindOff' | 'wordOn' | 'wordOff' | 'text' | 'textOurs' | 'places' | 'homeNewest' | 'brand' | 'brandName' | 'shopName' | 'supportHours' | 'supportDays' | 'answerUrgent' | 'answerNormal' | 'closesAfter' | 'kindUrgent' | 'kindNormal' | 'kindClosed' | 'kindOpen' | 'supportPhone' | 'supportWhatsapp' | 'staffDays' | 'lateUp' | 'privateData' | 'privateBrokers' | `feature_${FeatureKey | SiteFeatureKey}` | 'rules' | `limit_${LimitName}` | `stop_${EmergencyName}` | 'from' | 'until';
  role: string | null;
  from: string | null;
  to: string | null;
}

type Json = Record<string, unknown>;
const object = (v: unknown): Json => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Json) : {});
const text = (v: unknown): string | null => (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? String(v) : null);

/** Only the known keys of each action leave the server; everything else in the stored details stays inside. */
export function auditFacts(action: string, details: unknown): AuditFact[] {
  const d = object(details);
  const facts: AuditFact[] = [];
  const add = (what: AuditFact['what'], from: unknown, to: unknown, role: string | null = null) => {
    if (text(to) !== null && text(from) !== text(to)) facts.push({ what, role, from: text(from), to: text(to) });
  };
  /** The roles whose value is another one now, always in the same order; `none` = the value before Super Admin ever chose. */
  const perRole = (what: AuditFact['what'], from: Json, to: Json, none: unknown) => {
    for (const role of MEMBER_ROLES) add(what, from[role] ?? none, to[role], role);
  };
  switch (action) {
    case 'security.two_factor_roles.change':
      perRole('twoFactor', object(d.from), object(d.to), false);
      break;
    case 'security.device_limits.change':
      perRole('devices', object(d.from), object(d.to), null);
      break;
    case 'news.kinds.change': {
      const [from, to] = [d.from, d.to].map((v) => (Array.isArray(v) ? v.map(String) : [])) as [string[], string[]];
      for (const kind of to) if (!from.includes(kind)) add('newsOff', null, newsTitle(kind));
      for (const kind of from) if (!to.includes(kind)) add('newsOn', null, newsTitle(kind));
      break;
    }
    case 'agreement.days.change':
      add('answerDays', d.from, d.to);
      break;
    case 'agreement.line.change':
      // The new words, in each language that has other ones now.
      for (const lang of ['en', 'hi', 'gu']) if (object(d.from)[lang] !== object(d.to)[lang]) add('aanganLine', null, object(d.to)[lang]);
      break;
    case 'agreement.kinds.change': {
      const [from, to] = [d.from, d.to].map((v) => (Array.isArray(v) ? v.map(String) : [])) as [string[], string[]];
      for (const kind of to) if (!from.includes(kind)) add('kindOff', null, kind);
      for (const kind of from) if (!to.includes(kind)) add('kindOn', null, kind);
      break;
    }
    case 'words.change': {
      const [from, to] = [d.from, d.to].map((v) => (Array.isArray(v) ? v.map(String) : [])) as [string[], string[]];
      for (const word of to) if (!from.includes(word)) add('wordOn', null, word);
      for (const word of from) if (!to.includes(word)) add('wordOff', null, word);
      break;
    }
    case 'text.change': {
      const words = object(d.words);
      // Only where there are new words the old ones tell something; back to ours = what stands there again.
      for (const lang of ['en', 'hi', 'gu']) {
        const { from, to } = object(words[lang]);
        if (words[lang] !== undefined) add(to === null ? 'textOurs' : 'text', to === null ? null : from, to ?? from);
      }
      add('places', null, d.places === 1 ? null : d.places);
      break;
    }
    case 'brand.publish':
    case 'brand.back':
      for (const part of Array.isArray(d.parts) ? d.parts : []) add('brand', null, part);
      add('brandName', d.from, d.to);
      break;
    case 'site.home.change':
      add('homeNewest', d.from, d.to);
      break;
    case 'review.show':
    case 'review.refuse':
      add('shopName', null, d.shop);
      break;
    case 'support.time.change': {
      const hours = (v: Json) => (v.opens === undefined ? null : `${String(v.opens)}-${String(v.closes)}`);
      const days = (v: Json) => (Array.isArray(v.days) ? v.days.join() : null);
      add('supportHours', hours(object(d.from)), hours(object(d.to)));
      add('supportDays', days(object(d.from)), days(object(d.to)));
      break;
    }
    case 'support.answer.change':
      add('answerUrgent', object(d.from).urgent, object(d.to).urgent);
      add('answerNormal', object(d.from).normal, object(d.to).normal);
      add('closesAfter', object(d.from).closeDays, object(d.to).closeDays);
      break;
    case 'support.kinds.change':
      for (const [field, on, off] of [['urgent', 'kindUrgent', 'kindNormal'], ['off', 'kindClosed', 'kindOpen']] as const) {
        const [from, to] = [d.from, d.to].map((v) => (Array.isArray(object(v)[field]) ? (object(v)[field] as unknown[]).map(String) : [])) as [string[], string[]];
        for (const kind of to) if (!from.includes(kind)) add(on, null, kind);
        for (const kind of from) if (!to.includes(kind)) add(off, null, kind);
      }
      break;
    case 'support.numbers.change':
      // "-" = none any more.
      add('supportPhone', object(d.from).phone, object(d.to).phone ?? '-');
      add('supportWhatsapp', object(d.from).whatsapp, object(d.to).whatsapp ?? '-');
      break;
    case 'support.staff.change':
      add('staffDays', object(d.from).days, object(d.to).days);
      add('lateUp', object(d.from).late, object(d.to).late);
      break;
    case 'broker.private.change': {
      // Never which brokers: only on or off, and how many ("all" = every one).
      const many = (v: Json) => (v.on !== true ? 0 : v.all === true ? 'all' : Array.isArray(v.ids) ? v.ids.length : 0);
      add('privateData', object(d.from).on, object(d.to).on);
      add('privateBrokers', many(object(d.from)), many(object(d.to)));
      break;
    }
    case 'limits.change':
      for (const name of LIMIT_NAMES) add(`limit_${name}`, object(d.from)[name], object(d.to)[name]);
      break;
    case 'emergency.change':
      for (const name of EMERGENCIES) add(`stop_${name}`, name in object(d.from), name in object(d.to));
      break;
    case 'feature.change':
      facts.push({ what: `feature_${String(d.feature)}` as AuditFact['what'], role: text(d.role), from: text(d.from), to: text(d.to) });
      add('from', null, d.start);
      add('until', null, d.end);
      break;
    case 'feature.reset':
    case 'feature.restore':
      add('rules', null, d.rules);
      break;
    case 'payment.method.change': {
      const way = ({ provider, mode }: Json) => (provider === 'UPI' ? 'UPI' : provider === undefined ? null : `${String(provider)}.${String(mode)}`);
      add('payMethod', way(object(d.from)), way(object(d.to)));
      break;
    }
    case 'payment.upi.change':
      add('upiId', object(d.from).id, object(d.to).id);
      add('upiName', object(d.from).name, object(d.to).name);
      break;
    case 'payment.found':
    case 'payment.not_found':
      add('bill', null, d.bill);
      break;
    case 'payment.company':
      add('bill', null, d.bill);
      add('payKeys', null, d.to);
      break;
    case 'payment.keys.tested':
    case 'payment.keys.change':
      add('payKeys', null, d.to);
      break;
    case 'connection.block':
      add('days', null, d.days);
      break;
    case 'data.download':
      add('download', null, d.what, text(d.role));
      add('from', null, d.start);
      add('until', null, d.end);
      add('lines', null, d.count);
      break;
    case 'demo.config.change': {
      const [from, to] = [object(d.from), object(d.to)];
      add('demoOn', from.enabled, to.enabled);
      add('demoStart', from.start, to.start);
      add('demoDays', from.platformDays, to.platformDays);
      perRole('demoDays', object(from.days), Object.fromEntries(Object.entries(object(to.days)).map(([role, n]) => [role, n ?? to.platformDays])), from.platformDays);
      break;
    }
    case 'security.login_session.change':
      add('loginDays', object(d.from).rememberDays, object(d.to).rememberDays);
      break;
    case 'security.captcha_provider.change':
    case 'login.email_provider.change':
    case 'translation.provider.change':
    case 'login.method.change':
      add('provider', d.from, d.to);
      break;
    case 'policy.publish':
      add('version', d.from, d.to);
      break;
    case 'demo.invite_new':
      add('demoDays', null, d.days, text(d.role));
      add('uses', null, d.maxUses);
      break;
    case 'demo.apply_all':
      add('members', null, d.changed);
      break;
    case 'account.rera_ask':
    case 'member.rera_give':
    case 'member.rera_refuse':
    case 'member.rera_remove':
      add('rera', null, d.to);
      break;
    case 'account.shop_ask':
    case 'member.shop_give':
    case 'member.shop_refuse':
    case 'member.shop_remove':
      add('shop', null, d.to);
      break;
    case 'ticket.answer':
    case 'ticket.note':
    case 'ticket.change':
    case 'ticket.add':
    case 'ticket.phone_show':
      add('ticket', null, d.ticket);
      add('ticketState', null, d.to);
      add('ticketKind', null, d.category);
      add('ticketPriority', null, d.priority);
      break;
    case 'member.call':
      add('talkKind', null, d.kind);
      add('talkResult', null, d.result);
      break;
    case 'complaint.add':
    case 'complaint.about':
    case 'complaint.send_on':
    case 'complaint.decide':
      add('complaint', null, d.complaint);
      add('complaintEnd', null, d.outcome);
      add('days', null, d.days);
      add('property', null, d.property);
      add('ticket', null, d.ticket);
      break;
    case 'ticket.merge':
      add('ticket', d.from, d.ticket);
      break;
    case 'locker.look':
      add('project', null, d.project);
      add('paper', null, d.paper);
      break;
    case 'ticket.featured':
      add('ticket', null, d.ticket);
      add('property', null, d.property);
      break;
    case 'ticket.agreement_ask':
    case 'ticket.agreement_yes':
    case 'ticket.agreement_no':
    case 'ticket.agreement_look':
      add('ticket', null, d.ticket);
      add('agreement', null, d.agreement);
      break;
    case 'ticket.send_on':
      add('ticket', null, d.ticket);
      add('ticketSent', null, d.to);
      break;
    case 'ticket.assign':
      add('ticket', null, d.ticket);
      add('ticketPerson', null, d.to);
      break;
    case 'help.article_add':
    case 'help.article_change':
    case 'help.article_hide':
    case 'help.article_show':
    case 'help.reply_add':
    case 'help.reply_change':
    case 'help.reply_hide':
    case 'help.reply_show':
    case 'help.notice_add':
    case 'help.notice_end':
      facts.push({ what: 'words', role: null, from: d.from === d.to ? null : text(d.from), to: text(d.to) });
      break;
    case 'banner.add':
    case 'banner.change':
    case 'banner.photo':
    case 'banner.on':
    case 'banner.off':
    case 'banner.remove':
    case 'banner.restore':
      facts.push({ what: 'banner', role: null, from: d.from === d.to ? null : text(d.from), to: text(d.to) });
      break;
    case 'event.add':
    case 'event.change':
    case 'event.photo':
    case 'event.on':
    case 'event.off':
    case 'event.remove':
    case 'event.restore':
      facts.push({ what: 'event', role: null, from: d.from === d.to ? null : text(d.from), to: text(d.to) });
      break;
    case 'featured.add':
    case 'featured.change':
    case 'featured.end':
    case 'featured.refuse':
      add(d.of === 'PROJECT' ? 'project' : d.of === 'SHOP' ? 'shopName' : d.of === 'BROKER' ? 'broker' : 'property', null, d.name);
      add('until', d.from, d.to);
      add('ticket', null, d.ticket);
      break;
    case 'list.add':
    case 'list.change':
    case 'list.remove':
    case 'list.back':
      // The name always, also when only its Hindi / Gujarati changed.
      facts.push({ what: 'entry', role: null, from: d.from === d.to ? null : text(d.from), to: text(d.to) });
      break;
    case 'project.approve':
    case 'project.reject':
    case 'listing.approve':
    case 'listing.reject':
      add('property', null, d.property);
      break;
    case 'listing.reports_done':
    case 'listing.take_away':
    case 'listing.bring_back':
    case 'listing.forget':
    case 'listing.photo_add':
    case 'listing.photos_fine':
    case 'listing.photo_remove':
    case 'listing.hide':
    case 'listing.show':
    case 'listing.end':
    case 'listing.help_add':
    case 'listing.help_send':
    case 'listing.help_give':
    case 'listing.help_remove':
    case 'listing.help_sold':
    case 'listing.help_renew':
      add('property', null, d.property);
      break;
    case 'listing.correct':
      add('property', null, d.property);
      add('price', d.from, d.to);
      for (const field of Array.isArray(d.corrected) ? d.corrected : []) if (field !== 'price') add('corrected', null, field);
      break;
    case 'listing.not_double':
    case 'listing.join':
      add('property', d.from ?? d.other, d.property);
      break;
    case 'listing.owner':
      add('property', null, d.property);
      add('owner', d.from, d.to);
      break;
    case 'test.empty':
    case 'test.fill':
      add('properties', null, d.properties);
      break;
    case 'test.switch.change':
      add('switchPanel', d.from ?? true, d.to);
      break;
    case 'map.provider.change':
      add('mapProvider', d.from, d.to);
      break;
    case 'listing.free_number.change':
      add('freeListings', d.from, d.to);
      break;
    case 'place.change': {
      const [from, to] = [object(d.from), object(d.to)];
      add('paidPlace', null, to.what);
      add('planPrice', from.price, to.price);
      add('planDays', from.days, to.days);
      add('planOn', from.on, to.on);
      break;
    }
    case 'ad.ask':
    case 'ad.yes':
    case 'ad.no':
      add(d.of === 'EVENT' ? 'event' : 'banner', null, d.name);
      break;
    case 'plan.change': {
      const [from, to] = [object(d.from), object(d.to)];
      add('plan', null, `${text(to.role)}.${text(to.tier)}`);
      for (const lang of ['en', 'hi', 'gu']) add('planName', object(from.name)[lang], object(to.name)[lang]);
      add('planPrice', from.price, to.price);
      add('planDays', from.days, to.days);
      add('planOn', from.on, to.on);
      // No number written there = no limit.
      for (const [name, most] of Object.entries(object(to.limits))) add(`plan_${name as PlanNumber}`, object(from.limits)[name] ?? 'none', most ?? 'none');
      const [had, has] = [from.features, to.features].map((list) => (Array.isArray(list) ? list.map(String) : []));
      // Before 11.2 no plan said what it has: then nothing is told about it.
      if (from.features) {
        for (const key of has!) if (!had!.includes(key)) add('planHas', null, key);
        for (const key of had!) if (!has!.includes(key)) add('planLacks', null, key);
      }
      break;
    }
    case 'listing.per_day.change':
      add('listingsPerDay', d.from, d.to);
      break;
    case 'enquiry.per_day.change':
      add('enquiriesPerDay', d.from, d.to);
      break;
    case 'listing.video_minutes.change':
      add('videoMinutes', d.from, d.to);
      break;
    case 'team.staff_add':
    case 'team.staff_role':
      add('staffRole', d.from, d.to);
      break;
    case 'staff_role.new':
    case 'staff_role.change': {
      const [from, to] = [object(d.from), object(d.to)];
      // The name always, so the line says which role it was.
      facts.push({ what: 'staffRole', role: null, from: from.name === to.name ? null : text(from.name), to: text(to.name) });
      add('scope', from.scope, to.scope);
      const had = Array.isArray(from.rights) ? from.rights : [];
      const has = Array.isArray(to.rights) ? to.rights : [];
      for (const right of has) if (!had.includes(right)) add('rightOn', null, right);
      for (const right of had) if (!has.includes(right)) add('rightOff', null, right);
      break;
    }
    default:
      if (GROUP[action as AuditAction] === 'members' || GROUP[action as AuditAction] === 'demo') {
        add('state', d.from, d.to);
        add('days', null, d.days);
      }
  }
  return facts;
}
