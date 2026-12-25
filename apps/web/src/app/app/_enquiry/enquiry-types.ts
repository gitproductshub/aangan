import type { EnquirySide, EnquiryState, RatingPoint } from '@aangan/validation';
import type { BadgeTone } from '../../../components/Chip';
import type { Locale } from '../../../i18n/config';
import type { Messages } from '../../../i18n/en';
import { dayDate, indiaTime } from '../../../lib/date';
import type { OpenLine } from '../_find/find-types';
import { placeOf, titleOf, wordsFor } from '../_property/property-types';

/** Answers of GET /enquiries and /enquiries/:id (apps/api/src/enquiries/enquiries.service.ts). */
export interface Visit {
  at: string;
  state: 'ASKED' | 'AGREED' | 'OFF';
  /** This member proposed the time. */
  mine: boolean;
}
export interface EnquiryLine {
  id: string;
  side: EnquirySide;
  at: string;
  /** null = the other account is closed. */
  name: string | null;
  property: OpenLine | null;
  visit: Visit | null;
  status: EnquiryState | null;
  fresh: boolean;
  /** The other one is the broker of the owner (Phase 3.9). */
  broker: boolean;
}
export interface EnquiryFull extends EnquiryLine {
  phone: string | null;
  note: string | null;
  autoReply: string | null;
  /** What this member gave the owner. */
  rating: { stars: number; points: RatingPoint[] } | null;
}

export const STATE_TONE: Record<EnquiryState, BadgeTone> = { NEW: 'warn', CONTACTED: 'ok', CLOSED: 'off' };
export const VISIT_TONE: Record<Visit['state'], BadgeTone> = { ASKED: 'warn', AGREED: 'ok', OFF: 'off' };
/** "27/12/2026, 11:00" */
export function visitText(at: string): string {
  const { day, time } = indiaTime(at);
  return `${dayDate(day)}, ${time}`;
}
/** Still ahead: over or off, its chip says nothing any more. */
export const isAhead = (visit: Visit | null): visit is Visit => visit !== null && visit.state !== 'OFF' && Date.parse(visit.at) > Date.now();
/** "3 BHK Flat, Zanzarda Road, Junagadh" */
export const whatOf = (l: OpenLine, messages: Messages, locale: Locale): string => [titleOf(l, wordsFor(messages.property, l), locale), placeOf(l, locale)].filter(Boolean).join(', ');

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
    case 'VISIT_CHANGED':
      return t.CHANGED;
    case 'CAPTCHA_FAILED':
      return t.CHECK;
    default:
      return t.FAIL;
  }
}
