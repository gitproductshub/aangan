import type { ComplaintEnd, ComplaintKind, ReportReason } from '@aangan/validation';
import type { BadgeTone } from '../../../components/Chip';
import type { Messages } from '../../../i18n/en';
import type { Locale } from '../../../i18n/config';
import type { AccountRole } from '../../../lib/panel-nav';
import { type AdminListingLine, areaOf, nameOf } from '../_admin/listing-types';

/** Answers of apps/api/src/complaints. */
export type ComplaintView = 'OPEN' | 'SENT' | 'DONE';
export type ComplaintOutcome = ComplaintEnd | 'DOWN' | 'KEPT';
export interface ComplaintPerson {
  id: string;
  name: string;
  role: AccountRole;
  city: string | null;
}
export interface ComplaintLine {
  id: string;
  kind: ComplaintKind;
  reason: ReportReason | null;
  from: ComplaintPerson | null;
  /** So many members said it. */
  count: number;
  about: ComplaintPerson | null;
  listing: AdminListingLine | null;
  words: string | null;
  sentOn: boolean;
  outcome: ComplaintOutcome | null;
  at: string;
  doneAt: string | null;
}
export interface ComplaintRating {
  id: string;
  stars: number;
  points: string[];
  /** His own words, also when nobody else reads them (Phase 10.10). */
  words: string | null;
  at: string;
  /** Since when he is with Aangan, how many stars he gave in all, and how many low ones. */
  since: string;
  given: number;
  low: number;
  /** Only for Super Admin. */
  name: string | null;
  out: boolean;
}
export interface ComplaintFull extends ComplaintLine {
  /** Super Admin looks at one of a test account: that has no page of a member. */
  test: boolean;
  said: { id: string; from: ComplaintPerson | null; reason: ReportReason | null; words: string | null; at: string }[];
  ticket: { id: string; number: number } | null;
  sentOnWords: string | null;
  before: { id: string; kind: ComplaintKind; outcome: ComplaintOutcome | null; at: string }[];
  beforeCount: number;
  beforeBad: number;
  ratings: ComplaintRating[];
  ends: ComplaintEnd[];
  days: number | null;
  doneBy: string | null;
  doneWords: string | null;
}

type Words = Messages['complaints'];
/** "It is fake", or "Behaves badly". */
export const whatOf = (m: Messages, { kind, reason }: Pick<ComplaintLine, 'kind' | 'reason'>): string => (reason ? m.help.report.reasons[reason] : m.complaints.kinds[kind]);
/** The property, or the member it is about. */
export const aboutOf = (m: Messages, locale: Locale, { listing, about, kind, from }: Pick<ComplaintLine, 'listing' | 'about' | 'kind' | 'from'>): string => (listing ? nameOf(listing, m, locale) : (about?.name ?? (kind === 'RATING' ? (from?.name ?? '') : m.complaints.nobody)));
export const whereOf = (m: Messages, locale: Locale, { listing, about, kind, from }: Pick<ComplaintLine, 'listing' | 'about' | 'kind' | 'from'>): string => {
  if (listing) return `${areaOf(listing, m, locale)} · ${listing.owner.fullName}`;
  const who = kind === 'RATING' ? from : about;
  return who ? [m.panel.role[who.role], who.city].filter(Boolean).join(', ') : '';
};
export const END_TONE: Record<ComplaintOutcome, BadgeTone> = { WARNED: 'warn', HIDDEN: 'bad', SUSPENDED: 'bad', DOWN: 'bad', RATING_OUT: 'info', DONE: 'ok', NOTHING: 'off', KEPT: 'off' };
export const complaintError = (t: Words, code: string | undefined): string => (code && code in t.wrong ? t.wrong[code as keyof Words['wrong']] : t.wrong.FAIL);
