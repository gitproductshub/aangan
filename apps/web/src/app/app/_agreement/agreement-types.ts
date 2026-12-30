import type { FeeKind, ListingPurpose, ProjectKind } from '@aangan/validation';
import type { BadgeTone } from '../../../components/Chip';
import { type LookedProject, placeText, type ProjectTileLine } from '../../../components/project/project-look';
import { fill, type Locale } from '../../../i18n/config';
import type { Messages } from '../../../i18n/en';
import { dateText } from '../../../lib/date';
import { numberText, priceText, rupees } from '../../../lib/money';
import { budgetOf, wantsOf } from '../_customers/customer-types';
import type { OpenLine, OpenPage } from '../_find/find-types';
import { type ListingFull, type ListingLine, placeOf, priceOf, titleOf, wordsFor } from '../_property/property-types';

/** Answers of GET /agreements and /agreements/:id (apps/api/src/agreements/agreement-view.ts). */
export const AGREEMENT_TABS = ['waiting', 'sent', 'active', 'old'] as const;
export type AgreementTab = (typeof AGREEMENT_TABS)[number];
/** An owner to a broker, somebody's work for an owner, a broker to another broker, out of the Broker Network, what a customer looks for, a project of a builder to a broker, the work on it to a vendor. */
export type AgreementKind = 'OWNER_BROKER' | 'FOR_OWNER' | 'BROKER_BROKER' | 'NETWORK' | 'NEED' | 'PROJECT' | 'WORK';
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
type Glimpse = Pick<ListingLine, 'purpose' | 'form' | 'type' | 'city' | 'area' | 'bhk' | 'size' | 'unit' | 'price' | 'cover'> & {
  /** Of PROJECT and WORK; `units` null = the whole project, and `price` = the lowest one. */
  project?: { name: string; kinds: ProjectKind[]; units: string[] | null; /** Of a developer (Phase 7.10); without it of a builder. */ developer?: true };
};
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
  /** Of PROJECT: out of what a builder offers to every broker; the broker asked, the terms are fixed (Phase 6.7). */
  offered: boolean;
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
  /** What a builder gave him, while it is active; the units come from /agreements/:id/units. */
  project: LookedProject | null;
  /** His own project. */
  projectId: string | null;
  /** The page of the vendor he gave work to, if there is one (Phase 8.5). */
  shop: { id: string; name: string } | null;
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
/** Answer of GET /agreements/projects: what builders gave this broker. */
export interface LentProject extends Omit<LentLine, 'kind' | 'property'> {
  /** So many units it is about; null = all. */
  units: number | null;
  project: ProjectTileLine;
}
/** With whom a property stands: GET /my-listings/:id/broker and /brokers; a project: /builder/projects/:id/brokers. */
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
type Kinds = readonly ProjectKind[] | undefined;
/** The words of a project that has nothing but plots say "plot" (Phase 7.10). */
export const shareWords = (t: Messages['agreement'], kinds: Kinds): Messages['agreement']['share'] => (kinds?.length && kinds.every((k) => k === 'PLOT') ? { ...t.share, ...t.share.plots } : t.share);
/** "Whole project", or "3 units: A-101, A-102, A-103". */
export const unitsOf = (units: readonly string[] | null, t: Messages['agreement'], kinds?: Kinds): string => (units ? `${unitCount(units.length, t, kinds)}: ${units.join(', ')}` : t.share.whole);
export function unitCount(n: number, t: Messages['agreement'], kinds?: Kinds): string {
  const words = shareWords(t, kinds);
  return n === 1 ? words.oneUnit : fill(words.units, { n });
}
/** Whose project it is: "Builder" or "Developer". */
export const companyWord = ({ property: { project } }: Pick<AgreementLine, 'property'>, t: Messages['agreement']): string => (project?.developer ? t.share.developer : t.share.builder);
/** What an agreement is about: the property and its price, a project, or what a customer looks for and up to how much. */
export function aboutOf({ kind, property: p }: Pick<AgreementLine, 'kind' | 'property'>, messages: Messages, locale: Locale): { what: string; price: string | null } {
  if (p.project) return { what: [p.project.name, placeText(p, locale)].filter(Boolean).join(', '), price: p.price ? fill(messages.project.from, { p: priceText(p.price, messages.site.money) }) : null };
  if (kind !== 'NEED') return { what: propertyText(p, messages, locale), price: priceOf(p, messages) };
  const wish = { purpose: p.purpose, bhk: p.bhk, type: p.type, areaText: p.area?.en ?? null, max: p.price };
  return { what: wantsOf(wish, messages, locale), price: budgetOf(wish, messages) };
}
export const feeText = ({ feeKind, fee }: Terms, kind: AgreementKind, t: Messages['agreement']): string => (feeKind === 'PERCENT' ? fill(kind === 'PROJECT' ? t.share.feeOf : ofBrokers(kind) ? t.b2b.feeOf : t.feeOf, { n: numberText(fee) }) : kind === 'PROJECT' ? fill(t.share.amountOf, { n: rupees(fee) }) : rupees(fee));
/** Every term as "label, value". */
export function termRows(terms: Terms, kind: AgreementKind, t: Messages['agreement']): [string, string][] {
  const brokers = ofBrokers(kind);
  // First what is done, then what it costs.
  if (kind === 'WORK') return [[t.work.words, terms.words ?? ''], [t.work.fee, feeText(terms, kind, t)], [t.days, fill(t.daysOf, { n: terms.days })]];
  return [
    [kind === 'PROJECT' ? t.share.fee : kind === 'NEED' ? t.need.fee : brokers ? t.b2b.fee : t.fee, feeText(terms, kind, t)],
    [t.days, fill(t.daysOf, { n: terms.days })],
    ...(brokers || kind === 'PROJECT' ? [] : [[t.sole, terms.exclusive ? t.soleYes : t.soleNo] as [string, string]]),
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
                : a.kind === 'PROJECT'
                  ? (a.offered ? t.share.askAll : t.share.ask)
                : a.kind === 'WORK'
                  ? t.work.ask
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
    case 'OFFER_CHANGED':
      return t.CHANGED;
    case 'AGREEMENT_OPEN':
      return t.OPEN;
    case 'AGREEMENT_OFF':
      return t.OFF;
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
    case 'VENDOR_GONE':
      return t.VENDOR;
    case 'LISTING_CHANGED':
    case 'LISTING_GONE':
      return t.LISTING;
    case 'PROJECT_GONE':
      return t.PROJECT;
    case 'UNIT_CHANGED':
      return t.UNIT;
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
