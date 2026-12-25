import type { FeeKind, ListingPurpose } from '@aangan/validation';
import type { BadgeTone } from '../../../components/Chip';
import { fill, type Locale } from '../../../i18n/config';
import type { Messages } from '../../../i18n/en';
import { dateText } from '../../../lib/date';
import { numberText, rupees } from '../../../lib/money';
import { type ListingFull, type ListingLine, placeOf, titleOf, wordsFor } from '../_property/property-types';

/** Answers of GET /agreements and /agreements/:id (apps/api/src/agreements/agreement-view.ts). */
export const AGREEMENT_TABS = ['waiting', 'sent', 'active', 'old'] as const;
export type AgreementTab = (typeof AGREEMENT_TABS)[number];
export type AgreementState = 'PENDING' | 'COUNTER' | 'ACTIVE' | 'DONE' | 'REJECTED' | 'EXPIRED' | 'WITHDRAWN' | 'ENDED';
export interface Terms {
  feeKind: FeeKind;
  fee: number;
  days: number;
  exclusive: boolean;
  words: string | null;
}
export type Glimpse = Pick<ListingLine, 'purpose' | 'form' | 'type' | 'city' | 'area' | 'bhk' | 'size' | 'unit' | 'price' | 'cover'>;
export interface AgreementLine {
  id: string;
  number: string;
  kind: 'OWNER_BROKER' | 'FOR_OWNER';
  state: AgreementState;
  /** This member sent the first one. */
  mine: boolean;
  /** Who has to answer now. */
  turn: 'ME' | 'OTHER' | null;
  other: string;
  property: Glimpse;
  terms: Terms | null;
  at: string;
  answerBy: string | null;
  validUntil: string | null;
}
export interface AgreementAct {
  what: 'SENT' | 'COUNTER' | 'ACCEPTED' | 'REJECTED' | 'WITHDRAWN' | 'ENDED' | 'EXPIRED';
  no: number;
  /** null = Aangan, or the date. */
  mine: boolean | null;
  at: string;
  note: string | null;
  termsAt: string | null;
  moneyAt: string | null;
}
/** The record as one side reads it. */
export interface AgreementRecord extends AgreementLine {
  no: number;
  agreedNo: number | null;
  versions: { no: number; mine: boolean; at: string; terms: Terms | null }[];
  acts: AgreementAct[];
  me: string;
  acceptedAt: string | null;
  endedAt: string | null;
  line: Record<Locale, string>;
}
export interface AgreementFull extends AgreementRecord {
  phone: string | null;
  open: ListingFull | null;
  listingId: string | null;
}
/** What POST needs beside the terms: how many seconds ago each box was ticked, and in which language the line stood there. */
export interface Ticks {
  terms: number;
  money: number;
  lang: Locale;
}

export const STATE_TONE: Record<AgreementState, BadgeTone> = { PENDING: 'warn', COUNTER: 'warn', ACTIVE: 'ok', DONE: 'ok', REJECTED: 'bad', EXPIRED: 'off', WITHDRAWN: 'off', ENDED: 'off' };
/** "3 BHK Flat, Zanzarda Road, Junagadh" */
export const propertyText = (p: Glimpse, messages: Messages, locale: Locale): string => [titleOf(p, wordsFor(messages.property, p), locale), placeOf(p, locale)].filter(Boolean).join(', ');
export const feeText = ({ feeKind, fee }: Terms, t: Messages['agreement']): string => (feeKind === 'PERCENT' ? fill(t.feeOf, { n: numberText(fee) }) : rupees(fee));
/** Every term as "label, value". */
export function termRows(terms: Terms, t: Messages['agreement']): [string, string][] {
  return [
    [t.fee, feeText(terms, t)],
    [t.days, fill(t.daysOf, { n: terms.days })],
    [t.sole, terms.exclusive ? t.soleYes : t.soleNo],
    ...(terms.words ? [[t.words, terms.words] as [string, string]] : []),
  ];
}
/** The date that matters now: until when to answer, until when it runs, or when it was sent. */
export function dateLine(a: AgreementLine, t: Messages['agreement']): string {
  return a.answerBy ? fill(t.answerBy, { d: dateText(a.answerBy) }) : a.state === 'ACTIVE' && a.validUntil ? fill(t.runsTo, { d: dateText(a.validUntil) }) : dateText(a.at);
}
/** How it stands, as a heading and one line. */
export function nowText(a: AgreementLine, purpose: ListingPurpose, t: Messages['agreement']): [string, string] {
  const n = t.now;
  const [title = '', sub = ''] =
    a.state === 'DONE'
      ? a.mine
        ? n.doneMine
        : n.done
      : a.state === 'ACTIVE'
        ? a.turn === 'ME'
          ? n.newIn
          : a.turn === 'OTHER'
            ? n.newOut
            : n.active
        : a.state !== 'PENDING' && a.state !== 'COUNTER'
          ? n[a.state]
          : a.turn === 'OTHER'
            ? n.wait
            : a.kind === 'FOR_OWNER'
              ? n.check
              : a.state === 'COUNTER'
                ? n.counter
                : purpose === 'RENT'
                  ? n.askRent
                  : n.ask;
  const values = { n: a.other, d: dateText(a.answerBy ?? a.validUntil ?? a.at) };
  return [fill(title, values), fill(sub, values)];
}

export function agreementWrong(code: string | undefined, t: Messages['agreement']['wrong']): string {
  switch (code) {
    case 'AGREEMENT_CHANGED':
    case 'AGREEMENT_GONE':
    case 'LISTING_SENT':
      return t.CHANGED;
    case 'AGREEMENT_OPEN':
      return t.OPEN;
    case 'AGREEMENT_DAY_FULL':
      return t.DAY;
    case 'AGREEMENT_TOO_MANY':
      return t.MANY;
    case 'BROKER_GONE':
      return t.BROKER;
    case 'LISTING_CHANGED':
    case 'LISTING_GONE':
      return t.LISTING;
    case 'HELP_GONE':
      return t.LINK;
    case 'HELP_FULL':
      return t.LINKS;
    case 'LISTING_NOT_COMPLETE':
      return t.INCOMPLETE;
    default:
      return t.FAIL;
  }
}
