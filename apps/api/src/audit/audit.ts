import type { Db } from '../database/database.service.js';
import type { AccountRole, Prisma } from '../generated/prisma/client.js';
import { currentRequest } from '../common/request-context.js';

/**
 * Audit log base (V5-24 "audit log for admin / staff", P1 Security, Part 2 line 22 shows it to Super Admin).
 * Every audit row goes through `writeAudit`: one known action name, who did it, on what, a few details, and the
 * request ID (so support can match it with the server log). The table is append-only in the database itself.
 *
 * Details never hold personal data or secrets: a key that sounds like one is refused here (tests check it), except
 * values that are already encrypted (key ends in "Encrypted").
 */
export type AuditAction =
  | 'auth.login'
  | 'auth.logout'
  | 'auth.logout_all'
  // The lock screen of Super Admin / staff (Phase 2.9): opened with the authenticator; 5 wrong codes = logged out.
  | 'auth.unlock'
  | 'auth.unlock_failed'
  // "Switch panel" (Phase 2.9), written on the test account.
  | 'test.open'
  | 'test.close'
  | 'house.open'
  | 'house.close'
  | 'test.empty'
  | 'test.fill'
  | 'test.switch.change'
  | 'auth.register'
  | 'account.profile_update'
  /** A broker changed what everybody sees of him (Phase 5.1). */
  | 'broker.profile'
  | 'vendor.shop'
  /** A builder changed what everybody sees of the company (Phase 6.1). */
  | 'company.profile'
  /** The team of a company (Phase 6.4). */
  | 'company.invite'
  | 'company.join'
  | 'company.role'
  | 'company.remove'
  | 'broker.diary_export'
  | 'account.two_factor_on'
  | 'account.two_factor_off'
  | 'account.two_factor_replaced'
  | 'account.two_factor_backup_new'
  | 'account.data_export_request'
  | 'account.delete'
  | 'account.email_change'
  | 'security.account_locked'
  | 'system.super_admin_created'
  /** One-time staging clean-up of the owner's deleted / locked test accounts (SQL migration, owner OK 19 Dec). */
  | 'system.test_account_cleared'
  // Super Admin on a member (P1 Members / Demo, Phase 2.1), each with its reason where one is asked.
  | 'member.approve'
  | 'member.reject'
  | 'member.suspend'
  | 'member.block'
  | 'member.restore'
  /** The days of a suspension are over: opened by the server itself. */
  | 'member.hold_over'
  // Tickets of support (Phase 9.3): what the team did with one.
  | 'ticket.answer'
  | 'ticket.note'
  | 'ticket.change'
  | 'ticket.assign'
  | 'ticket.add'
  | 'ticket.merge'
  | 'ticket.send_on'
  | 'ticket.featured'
  // The record of an agreement in a dispute (Phase 9.11).
  | 'ticket.agreement_ask'
  | 'ticket.agreement_yes'
  | 'ticket.agreement_no'
  | 'ticket.agreement_look'
  | 'ticket.phone_show'
  // Complaints (Phase 9.9): out of a ticket, about whom, on to Super Admin, decided.
  | 'complaint.add'
  | 'complaint.about'
  | 'complaint.send_on'
  | 'complaint.decide'
  // Member tools (Phase 2.2).
  | 'member.logout'
  // Super Admin's own hand on an account, a property and the copy of the data (Phase 10.7).
  | 'member.add'
  | 'member.edit'
  | 'member.close'
  | 'member.open_closed'
  | 'member.forget'
  | 'member.data_ready'
  | 'account.data_download'
  /** Super Admin took a list out as a file (Phase 10.14). */
  | 'data.download'
  | 'listing.take_away'
  | 'listing.bring_back'
  | 'listing.forget'
  // Help of the staff for one member (Phase 9.6).
  | 'member.google_off'
  | 'member.free_days'
  | 'member.code_sent'
  | 'member.look'
  /** Super Admin opened the private book of a broker (V3-10). */
  | 'member.look_private'
  | 'member.look_end'
  | 'member.two_factor_reset'
  | 'member.email_back'
  | 'member.email_free'
  | 'member.merge'
  | 'member.merged'
  // Demo control (Phase 2.3): one member's own demo, everybody's, and the invites.
  | 'member.demo_give'
  | 'member.demo_add'
  | 'member.demo_less'
  | 'member.demo_end'
  | 'member.activate'
  // Another phone number (owner 18 Dec 2026, Phase 2.5): asked / taken back by the member, decided by Super Admin or staff.
  | 'account.phone_ask'
  | 'account.phone_ask_back'
  | 'member.phone_change'
  | 'member.phone_refuse'
  // Staff looked at the full number of a member (owner, 29/12/2026; Phase 9.1).
  | 'member.phone_show'
  | 'member.note'
  | 'member.call'
  // RERA badge (P1 Members, Phase 2.6).
  | 'account.rera_ask'
  | 'account.rera_ask_back'
  | 'member.rera_give'
  | 'member.rera_refuse'
  | 'member.rera_remove'
  // The same badge for the shop of a vendor (P6, Phase 8.4).
  | 'account.shop_ask'
  | 'account.shop_ask_back'
  | 'member.shop_give'
  | 'member.shop_refuse'
  | 'member.shop_remove'
  // Lists of Super Admin (P1 Master data, Phase 2.6).
  | 'list.add'
  | 'list.change'
  | 'list.remove'
  | 'list.back'
  // Help and notices, changed by staff (Phase 9.10).
  | 'help.article_add'
  | 'help.article_change'
  | 'help.article_hide'
  | 'help.article_show'
  | 'help.reply_add'
  | 'help.reply_change'
  | 'help.reply_hide'
  | 'help.reply_show'
  | 'help.notice_add'
  | 'help.notice_end'
  // The ad banner on the public Home (Phase 7.11).
  | 'banner.add'
  | 'banner.change'
  | 'banner.photo'
  | 'banner.on'
  | 'banner.off'
  | 'banner.order'
  | 'banner.remove'
  | 'banner.restore'
  // Events and Featured places on the website (Phase 10.13).
  | 'event.add'
  | 'event.change'
  | 'event.photo'
  | 'event.on'
  | 'event.off'
  | 'event.remove'
  | 'event.restore'
  | 'featured.add'
  | 'featured.change'
  | 'featured.end'
  | 'featured.refuse'
  // A member's own property (Phase 3.2).
  | 'listing.send'
  | 'listing.reopen'
  | 'listing.remove'
  | 'listing.restore'
  // ... while it is Live (Phase 3.4).
  | 'listing.price'
  | 'listing.available'
  | 'listing.deal'
  | 'listing.sold'
  | 'listing.renew'
  // The doors of a broker's property: Broker Network and website (Phase 5.7).
  | 'listing.network'
  | 'listing.website'
  // A rented-out one put up again as it was, without a new check (Phase 3.5a).
  | 'listing.again'
  | 'listing.publish'
  | 'listing.unpublish'
  // Super Admin about a property (P1 Listing, Phase 3.4); written on its owner.
  // A builder with the projects of the company, and what Super Admin decided about one (Phase 6.2).
  | 'project.send'
  | 'project.fill'
  | 'project.reopen'
  | 'project.remove'
  | 'project.restore'
  | 'unit.add'
  | 'unit.status'
  | 'unit.remove'
  | 'project.open'
  | 'project.fee_paid'
  | 'project.approve'
  | 'project.reject'
  | 'locker.open'
  | 'locker.refused'
  | 'locker.closed'
  /** Staff opened a paper of a project (Phase 9.8). */
  | 'locker.look'
  | 'listing.approve'
  | 'listing.reject'
  | 'listing.owner'
  // Reported by members, looked at, stays up (Phase 3.8).
  | 'listing.reports_done'
  // Aangan about a property of a member (Phase 9.7).
  | 'listing.correct'
  | 'listing.photo_add'
  | 'listing.hide'
  | 'listing.show'
  | 'listing.end'
  | 'listing.help_add'
  | 'listing.help_send'
  | 'listing.help_give'
  | 'listing.help_remove'
  | 'listing.help_sold'
  | 'listing.help_renew'
  // Two that look like one, and photos that are not good enough (Phase 9.8).
  | 'listing.not_double'
  | 'listing.join'
  | 'listing.photos_fine'
  | 'listing.photo_remove'
  | 'listing.free_number.change'
  | 'plan.change'
  // Paid places (Phase 11.9): a price, and the banners and events that members ask for.
  | 'place.change'
  | 'ad.ask'
  | 'ad.yes'
  | 'ad.no'
  | 'listing.video_minutes.change'
  | 'listing.per_day.change'
  | 'enquiry.per_day.change'
  | 'demo.apply_all'
  | 'demo.invite_new'
  | 'demo.invite_end'
  // More Super Admins (Phase 2.4).
  | 'team.super_admin_add'
  | 'team.access_close'
  | 'team.access_open'
  // Staff and their roles (P1 RBAC, Phase 2.5).
  | 'team.staff_add'
  | 'team.staff_role'
  | 'team.two_factor_reset'
  | 'staff_role.new'
  | 'staff_role.change'
  // Super Admin settings (change log of each switch, with 2FA).
  | 'security.captcha_provider.change'
  | 'login.email_provider.change'
  | 'map.provider.change'
  | 'translation.provider.change'
  | 'login.method.change'
  | 'security.login_session.change'
  | 'security.two_factor_roles.change'
  | 'security.device_limits.change'
  | 'news.kinds.change'
  // Agreements and the private data of a broker (Phase 10.8).
  | 'agreement.days.change'
  | 'agreement.line.change'
  | 'agreement.kinds.change'
  | 'broker.private.change'
  // Words that are not allowed, reviews and the settings of support (Phase 10.10).
  | 'words.change'
  // The words of Aangan and the start page of the website (Phase 10.11).
  | 'text.change'
  /** Name, logo, colour ... for everybody (Phase 10.12). */
  | 'brand.publish'
  | 'brand.back'
  | 'site.home.change'
  | 'review.show'
  | 'review.refuse'
  | 'support.time.change'
  | 'support.answer.change'
  | 'support.kinds.change'
  | 'support.numbers.change'
  | 'support.staff.change'
  // Limits and blocked internet connections (Phase 10.4).
  | 'limits.change'
  // The emergency switches (Phase 10.6).
  | 'emergency.change'
  | 'feature.change'
  | 'feature.reset'
  | 'feature.restore'
  /** Which way money comes to Aangan (Phase 11.3); of the keys only which company. */
  | 'payment.method.change'
  | 'payment.upi.change'
  | 'payment.keys.change'
  /** The member says he has paid; nobody looked for 24 hours (Phase 11.4). */
  | 'payment.sent'
  | 'payment.overdue'
  | 'payment.found'
  | 'payment.not_found'
  /** Razorpay or Cashfree says that it is paid (Phase 11.6). */
  | 'payment.company'
  | 'payment.keys.tested'
  | 'connection.block'
  | 'connection.open'
  | 'demo.config.change'
  /** A new version of the Terms / Privacy is live (Phase 2.2a). */
  | 'policy.publish'
  // Every changing request of Super Admin / staff (admin-audit.interceptor.ts).
  | 'admin.request';

export interface AuditEntry {
  actorUserId: string | null;
  actorRole: AccountRole | null;
  action: AuditAction;
  entityType?: string;
  entityId?: string;
  details?: Prisma.InputJsonObject;
}

// The whole key ("email"), its last camelCase part ("oldEmail") or its last snake_case part ("old_email").
const PERSONAL_KEY =
  /^(email|phone|mobile|otp|code|token|password|secret|cookie|ip|address|aadhaar|pan)$|[a-z0-9](Email|Phone|Mobile|Otp|Code|Token|Password|Secret|Cookie|Ip|Address|Aadhaar|Pan)$|_(email|phone|mobile|otp|code|token|password|secret|cookie|ip|address|aadhaar|pan)$/;

/** Throws when a detail key would put personal data or a secret into the audit log (a programming mistake). */
export function checkAuditDetails(details: Prisma.InputJsonObject): void {
  for (const key of Object.keys(details)) {
    if (PERSONAL_KEY.test(key)) {
      throw new Error(`audit detail "${key}" looks like personal data; store it encrypted or not at all`);
    }
  }
}

/**
 * Adds one audit row (or one per entry) inside the caller's transaction. createMany (no RETURNING): row-level security
 * lets a member add an audit row but not read it back (only Super Admin reads the audit log).
 */
export async function writeAudit(db: Db, entries: AuditEntry | AuditEntry[]): Promise<void> {
  const requestId = currentRequest()?.requestId ?? null;
  await db.auditLog.createMany({
    data: [entries].flat().map((entry) => {
      if (entry.details) checkAuditDetails(entry.details);
      return {
        actorUserId: entry.actorUserId,
        actorRole: entry.actorRole,
        action: entry.action,
        entityType: entry.entityType ?? null,
        entityId: entry.entityId ?? null,
        requestId,
        ...(entry.details ? { details: entry.details } : {}),
      };
    }),
  });
}
