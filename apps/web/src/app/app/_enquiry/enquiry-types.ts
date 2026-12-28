import type { EnquirySide, EnquiryState, RatingPoint } from '@aangan/validation';
import type { BadgeTone } from '../../../components/Chip';
import type { Locale } from '../../../i18n/config';
import type { Messages } from '../../../i18n/en';
import { dayDate, indiaTime } from '../../../lib/date';
import type { OpenLine } from '../_find/find-types';
import { type Names, nameIn, placeOf, titleOf, wordsFor } from '../_property/property-types';

/** Answers of GET /enquiries and /enquiries/:id (apps/api/src/enquiries/enquiries.service.ts). */
export interface Visit {
  at: string;
  state: 'ASKED' | 'AGREED' | 'OFF';
  /** This member proposed the time. */
  mine: boolean;
}
/** A project of a builder that somebody asked about (Phase 6.5). */
interface EnquiryProject {
  id: string;
  name: string | null;
  city: Names | null;
  area: Names | null;
  cover: string | null;
}
export interface EnquiryLine {
  id: string;
  side: EnquirySide;
  at: string;
  /** null = the other account is closed. */
  name: string | null;
  property: OpenLine | null;
  project: EnquiryProject | null;
  visit: Visit | null;
  status: EnquiryState | null;
  fresh: boolean;
  /** The other one is the broker of the owner (Phase 3.9). */
  broker: boolean;
}
export interface EnquiryFull extends EnquiryLine {
  /** About a project: who of the company the number belongs to; null = about a property. */
  contact: string | null;
  phone: string | null;
  note: string | null;
  autoReply: string | null;
  /** What this member gave the owner. */
  rating: { stars: number; points: RatingPoint[] } | null;
}

export const STATE_TONE: Record<EnquiryState, BadgeTone> = { NEW: 'warn', CONTACTED: 'ok', CLOSED: 'off' };
export const VISIT_TONE: Record<Visit['state'], BadgeTone> = { ASKED: 'warn', AGREED: 'ok', OFF: 'off' };
/** "27/12/2026, 11:00 AM" */
export function visitText(at: string): string {
  const { day, time } = indiaTime(at);
  return `${dayDate(day)}, ${time}`;
}
/** Still ahead: over or off, its chip says nothing any more. */
export const isAhead = (visit: Visit | null): visit is Visit => visit !== null && visit.state !== 'OFF' && Date.parse(visit.at) > Date.now();
/** "3 BHK Flat, Zanzarda Road, Junagadh" */
export const whatOf = (l: OpenLine, messages: Messages, locale: Locale): string => [titleOf(l, wordsFor(messages.property, l), locale), placeOf(l, locale)].filter(Boolean).join(', ');

/** The property or project of an enquiry in one line; null = not open now. */
export function askedText({ property, project }: Pick<EnquiryLine, 'property' | 'project'>, messages: Messages, locale: Locale): string | null {
  if (property) return whatOf(property, messages, locale);
  return project && [project.name ?? messages.project.noName, ...[project.area, project.city].flatMap((n) => (n ? [nameIn(n, locale)] : []))].join(', ');
}
/** Still there to be seen. */
export const stillUp = ({ property, project }: Pick<EnquiryLine, 'property' | 'project'>): boolean => (property ? !property.sold : project !== null);
type Words = Messages['enquiry'];
/** The words of an enquiry: to an owner, to the broker of the owner, or to the company of a project. */
export function wordsOf({ enquiry: e }: Messages, to: 'owner' | 'broker' | 'builder'): Words {
  if (to !== 'builder') return to === 'broker' ? { ...e, ...e.ofBroker } : e;
  const { visitNone, closed, ...p } = e.ofProject;
  return { ...e, ...p, noProperty: closed, visit: { ...e.visit, none: visitNone }, wrong: { ...e.wrong, CLOSED: closed } };
}

export function wrongText(code: string | undefined, t: Messages['enquiry']['wrong']): string {
  switch (code) {
    case 'ENQUIRY_DAY_FULL':
      return t.DAY_FULL;
    case 'LISTING_GONE':
    case 'LISTING_CHANGED':
      return t.CLOSED;
    case 'ENQUIRY_OWN':
      return t.OWN;
    case 'ENQUIRY_GONE':
    case 'LEAD_GONE':
    case 'VISIT_CHANGED':
      return t.CHANGED;
    case 'CAPTCHA_FAILED':
      return t.CHECK;
    default:
      return t.FAIL;
  }
}
