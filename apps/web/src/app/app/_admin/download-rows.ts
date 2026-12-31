import type { AgreementKindName, AreaUnit, ComplaintKind, DownloadKind, ReportReason, TicketCategory, TicketPriority, TicketState } from '@aangan/validation';
import { fill, type Locale } from '../../../i18n/config';
import type { Messages } from '../../../i18n/messages';
import { dayDate, indiaTime } from '../../../lib/date';
import type { AgreementState } from '../_agreement/agreement-types';
import { type ListingStatus, type Names, nameIn, sizeText } from '../_property/property-types';
import { actionText, factText } from './audit-text';
import type { AuditRow } from './control-types';
import type { MemberListRow, MemberRole } from './member-types';

interface Who {
  name: string;
  role: string;
  phone: string | null;
}
interface Thing {
  type: Names | null;
  area: Names | null;
  name: string | null;
}
/** Answers of apps/api/src/admin/download.controller.ts: the lines of a file, by what is in it. */
export interface DownloadRows {
  members: { name: string; role: MemberRole; city: string | null; phone: string | null; email: string; state: MemberListRow['status']; at: string; demoEndsAt: string | null }[];
  listings: { type: Names | null; purpose: 'SELL' | 'RENT'; bhk: number | null; size: number | null; unit: AreaUnit | null; area: Names | null; city: Names | null; price: number | null; state: ListingStatus; owner: Who; at: string; liveUntil: string | null }[];
  projects: { name: string | null; company: string | null; owner: Who; area: Names | null; city: Names | null; state: string; at: string; approvedAt: string | null }[];
  leads: { about: 'listing' | 'project' | 'shop'; thing: Thing; from: Who; to: Who; state: 'NEW' | 'CONTACTED' | 'CLOSED'; visitAt: string | null; at: string }[];
  agreements: { number: string; kind: AgreementKindName; thing: Thing; from: string; to: string; state: AgreementState; at: string; acceptedAt: string | null; validUntil: string | null }[];
  tickets: { number: number; name: string | null; phone: string | null; category: TicketCategory; priority: TicketPriority; state: TicketState; at: string; answeredAt: string | null; closedAt: string | null; stars: number | null }[];
  complaints: { kind: ComplaintKind; reason: ReportReason | null; from: string | null; about: string | null; outcome: string | null; at: string; doneAt: string | null }[];
  changes: Pick<AuditRow, 'at' | 'action' | 'by' | 'on' | 'reason' | 'facts'>[];
}
export type FileCell = string | number | null;
type Column = keyof Messages['download']['col'];
type Columns<K extends DownloadKind> = [Column, (row: DownloadRows[K][number]) => FileCell][];

/** The sheet of one kind: the names of its columns, then its lines, in the language of the screen. */
export function sheetOf(what: DownloadKind, rows: DownloadRows[DownloadKind], m: Messages, locale: Locale): FileCell[][] {
  const word = (words: object, key: string | null): string | null => (key === null ? null : ((words as Record<string, string>)[key] ?? key));
  const name = (n: Names | null) => n && nameIn(n, locale);
  const day = (iso: string | null) => iso && dayDate(indiaTime(iso).day);
  const moment = (iso: string | null) => iso && `${day(iso)}, ${indiaTime(iso).time}`;
  const role = (key: string) => word(m.panel.role, key);
  const thing = (t: Thing) => [t.name ?? name(t.type), name(t.area)].filter(Boolean).join(', ');
  const type = (t: Names | null, bhk: number | null) => [bhk && fill(m.property.bhkOf, { n: bhk }), name(t)].filter(Boolean).join(' ');
  const columns: { [K in DownloadKind]: Columns<K> } = {
    members: [
      ['name', (r) => r.name],
      ['role', (r) => role(r.role)],
      ['city', (r) => r.city],
      ['phone', (r) => r.phone],
      ['email', (r) => r.email],
      ['state', (r) => m.admin.state[r.state]],
      ['joined', (r) => day(r.at)],
      ['demoEnds', (r) => day(r.demoEndsAt)],
    ],
    listings: [
      ['type', (r) => type(r.type, r.bhk)],
      ['purpose', (r) => word(m.listings.purpose, r.purpose)],
      ['size', (r) => r.size && sizeText(r.size, r.unit, m.property)],
      ['area', (r) => name(r.area)],
      ['city', (r) => name(r.city)],
      ['price', (r) => r.price],
      ['state', (r) => word(m.listings.state, r.state)],
      ['owner', (r) => r.owner.name],
      ['role', (r) => role(r.owner.role)],
      ['phone', (r) => r.owner.phone],
      ['added', (r) => day(r.at)],
      ['liveUntil', (r) => day(r.liveUntil)],
    ],
    projects: [
      ['project', (r) => r.name],
      ['company', (r) => r.company],
      ['area', (r) => name(r.area)],
      ['city', (r) => name(r.city)],
      ['state', (r) => word(m.projects.state, r.state)],
      ['owner', (r) => r.owner.name],
      ['role', (r) => role(r.owner.role)],
      ['phone', (r) => r.owner.phone],
      ['added', (r) => day(r.at)],
      ['approved', (r) => day(r.approvedAt)],
    ],
    leads: [
      ['on', (r) => moment(r.at)],
      ['about', (r) => thing(r.thing)],
      ['asked', (r) => r.from.name],
      ['phone', (r) => r.from.phone],
      ['askedOf', (r) => r.to.name],
      ['role', (r) => role(r.to.role)],
      ['phone', (r) => r.to.phone],
      ['state', (r) => m.enquiry.states[r.state]],
      ['visit', (r) => moment(r.visitAt)],
    ],
    agreements: [
      ['number', (r) => r.number],
      ['kind', (r) => m.agreementRules.kinds[r.kind][0] ?? r.kind],
      ['about', (r) => thing(r.thing)],
      ['first', (r) => r.from],
      ['second', (r) => r.to],
      ['state', (r) => m.agreement.states[r.state]],
      ['on', (r) => moment(r.at)],
      ['accepted', (r) => moment(r.acceptedAt)],
      ['until', (r) => day(r.validUntil)],
    ],
    tickets: [
      ['number', (r) => r.number],
      ['name', (r) => r.name],
      ['phone', (r) => r.phone],
      ['kind', (r) => m.support.kinds[r.category]],
      ['urgent', (r) => m.tickets.priorities[r.priority]],
      ['state', (r) => m.tickets.states[r.state]],
      ['on', (r) => moment(r.at)],
      ['answered', (r) => moment(r.answeredAt)],
      ['closed', (r) => moment(r.closedAt)],
      ['stars', (r) => r.stars],
    ],
    complaints: [
      ['on', (r) => moment(r.at)],
      ['kind', (r) => word(m.complaints.kinds, r.kind)],
      ['reason', (r) => word(m.help.report.reasons, r.reason)],
      ['from', (r) => r.from],
      ['against', (r) => r.about],
      ['result', (r) => word(m.complaints.ends, r.outcome)],
      ['decided', (r) => moment(r.doneAt)],
    ],
    changes: [
      ['on', (r) => moment(r.at)],
      ['change', (r) => actionText(m, r.action)],
      ['about', (r) => r.on?.fullName ?? null],
      ['by', (r) => r.by?.fullName ?? m.activity.self],
      ['details', (r) => r.facts.map((f) => factText(m, f, locale)).join('; ')],
      ['reason', (r) => r.reason],
    ],
  };
  const own = columns[what] as Columns<DownloadKind>;
  return [own.map(([column]) => m.download.col[column]), ...rows.map((row) => own.map(([, read]) => read(row as never)))];
}
