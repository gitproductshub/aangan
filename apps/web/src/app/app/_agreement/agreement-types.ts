import type { FeeKind, ListingPurpose } from '@aangan/validation';
import type { BadgeTone } from '../../../components/Chip';
import { fill, type Locale } from '../../../i18n/config';
import type { Messages } from '../../../i18n/en';
import { dateText } from '../../../lib/date';
import { numberText, rupees } from '../../../lib/money';
import { budgetOf, wantsOf } from '../_customers/customer-types';
import type { OpenLine, OpenPage } from '../_find/find-types';
import { type ListingFull, type ListingLine, placeOf, priceOf, titleOf, wordsFor } from '../_property/property-types';

/** Answers of GET /agreements and /agreements/:id (apps/api/src/agreements/agreement-view.ts). */
export const AGREEMENT_TABS = ['waiting', 'sent', 'active', 'old'] as const;
export type AgreementTab = (typeof AGREEMENT_TABS)[number];
/** An owner to a broker, somebody's work for an owner, a broker to another broker, out of the Broker Network, what a customer looks for. */
export type AgreementKind = 'OWNER_BROKER' | 'FOR_OWNER' | 'BROKER_BROKER' | 'NETWORK' | 'NEED';
/** Between two brokers: a part of the commission, and only a record of it. */
export const ofBrokers = (kind: AgreementKind): boolean => kind === 'BROKER_BROKER' || kind === 'NETWORK' || kind === 'NEED';
export type AgreementState = 'PENDING' | 'COUNTER' | 'ACTIVE' | 'DONE' | 'REJECTED' | 'EXPIRED' | 'WITHDRAWN' | 'ENDED';
export interface Terms {
  feeKind: FeeKind;
  fee: number;
  days: number;
  exclusive: boolean;
  words: string | null;
}
type Glimpse = Pick<ListingLine, 'purpose' | 'form' | 'type' | 'city' | 'area' | 'bhk' | 'size' | 'unit' | 'price' | 'cover'>;
export interface AgreementLine {
  id: string;
  number: string;
  kind: AgreementKind;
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
/** What each of two brokers writes down once: only a record (V3-8). */
export const MARKS = ['DEAL_DONE', 'FEE_PAID'] as const;
export type Mark = (typeof MARKS)[number];
export interface AgreementAct {
  what: 'SENT' | 'COUNTER' | 'ACCEPTED' | 'REJECTED' | 'WITHDRAWN' | 'ENDED' | 'EXPIRED' | Mark;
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
  /** What another broker gave him, while it is active: as every buyer sees it (V3-9). */
  lent: OpenPage | null;
  /** Whose wish he sent; only the one who sent it reads this. */
  customer: { id: string; name: string } | null;
  listingId: string | null;
}
/** Answer of GET /agreements/properties: what owners and other brokers gave this broker. */
export interface LentLine {
  /** The agreement. */
  id: string;
  number: string;
  kind: AgreementKind;
  from: string;
  terms: Terms | null;
  validUntil: string;
  property: OpenLine;
}
/** With whom a property stands: GET /my-listings/:id/broker and /brokers. */
export interface StandsWith {
  id: string;
  name: string;
  state: 'PENDING' | 'COUNTER' | 'ACTIVE';
  until: string;
  /** He waits for an answer (Broker Network). */
  asks?: boolean;
}
/** What POST needs beside the terms: how many seconds ago each box was ticked, and in which language the line stood there. */
export interface Ticks {
  terms: number;
  money: number;
  lang: Locale;
}

export const STATE_TONE: Record<AgreementState, BadgeTone> = { PENDING: 'warn', COUNTER: 'warn', ACTIVE: 'ok', DONE: 'ok', REJECTED: 'bad', EXPIRED: 'off', WITHDRAWN: 'off', ENDED: 'off' };
/** "3 BHK Flat, Zanzarda Road, Junagadh" */
const propertyText = (p: Glimpse, messages: Messages, locale: Locale): string => [titleOf(p, wordsFor(messages.property, p), locale), placeOf(p, locale)].filter(Boolean).join(', ');
/** What an agreement is about: the property and its price, or what a customer looks for and up to how much. */
export function aboutOf({ kind, property: p }: Pick<AgreementLine, 'kind' | 'property'>, messages: Messages, locale: Locale): { what: string; price: string | null } {
  if (kind !== 'NEED') return { what: propertyText(p, messages, locale), price: priceOf(p, messages) };
  const wish = { purpose: p.purpose, bhk: p.bhk, type: p.type, areaText: p.area?.en ?? null, max: p.price };
  return { what: wantsOf(wish, messages, locale), price: budgetOf(wish, messages) };
}
export const feeText = ({ feeKind, fee }: Terms, kind: AgreementKind, t: Messages['agreement']): string => (feeKind === 'PERCENT' ? fill(ofBrokers(kind) ? t.b2b.feeOf : t.feeOf, { n: numberText(fee) }) : rupees(fee));
/** Every term as "label, value". */
export function termRows(terms: Terms, kind: AgreementKind, t: Messages['agreement']): [string, string][] {
  const brokers = ofBrokers(kind);
  return [
    [kind === 'NEED' ? t.need.fee : brokers ? t.b2b.fee : t.fee, feeText(terms, kind, t)],
    [t.days, fill(t.daysOf, { n: terms.days })],
    ...(brokers ? [] : [[t.sole, terms.exclusive ? t.soleYes : t.soleNo] as [string, string]]),
    ...(terms.words ? [[t.words, terms.words] as [string, string]] : []),
  ];
}
/** The date that matters now: until when to answer, until when it runs, or when it was sent. */
export function dateLine(a: AgreementLine, t: Messages['agreement']): string {
  return a.answerBy ? fill(t.answerBy, { d: dateText(a.answerBy) }) : a.state === 'ACTIVE' && a.validUntil ? fill(t.runsTo, { d: dateText(a.validUntil) }) : dateText(a.at);
}
/** How it stands, as a heading and one line. */
export function nowText(a: AgreementLine, purpose: ListingPurpose, messages: Messages): [string, string] {
  const t = messages.agreement;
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
                : a.kind === 'NETWORK'
                  ? messages.network.ask
                : a.kind === 'NEED'
                  ? t.need.ask
                : a.kind === 'BROKER_BROKER'
                  ? t.b2b[purpose === 'RENT' ? 'askRent' : 'ask']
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
    case 'NETWORK_CHANGED':
      return t.CHANGED;
    case 'AGREEMENT_OPEN':
      return t.OPEN;
    case 'AGREEMENT_DAY_FULL':
      return t.DAY;
    case 'AGREEMENT_TOO_MANY':
      return t.MANY;
    case 'NETWORK_FULL':
      return t.FULL;
    case 'NETWORK_DEMO':
      return t.DEMO;
    case 'CUSTOMER_GONE':
    case 'NEED_EMPTY':
      return t.WISH;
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
