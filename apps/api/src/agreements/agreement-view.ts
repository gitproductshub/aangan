import type { AreaUnit, FeeKind, ListingPurpose, ProjectKind, PropertyForm } from '@aangan/validation';
import type { Prisma } from '../generated/prisma/client.js';
import type { ListingFull, Names } from '../listings/listing-view.js';
import type { Listed } from '../listings/open-more.js';
import type { OpenFull } from '../listings/open-view.js';
import type { LookedProject } from '../projects/project-view.js';
import { AANGAN_LINE, type AanganLine, LANGS } from './aangan-line.js';
import { type AgreementKind, type AgreementState, agreementState, turnOf } from './agreement-state.js';

export interface Terms {
  feeKind: FeeKind;
  fee: number;
  days: number;
  exclusive: boolean;
  words: string | null;
}
/** Of PROJECT: which one, and which units of it; null = all of them. */
interface ProjectGlimpse {
  name: string;
  kinds: ProjectKind[];
  units: string[] | null;
  /** Of a developer (Phase 7.10); without it of a builder. */
  developer?: true;
}
/** The property as it stood on the paper: never the address. Of NEED what a customer looks for: `area` in his broker's words, `price` = up to. Of PROJECT `price` = the lowest one. */
export interface Glimpse {
  purpose: ListingPurpose;
  form: PropertyForm | null;
  type: Names | null;
  city: Names | null;
  area: Names | null;
  bhk: number | null;
  size: number | null;
  unit: AreaUnit | null;
  price: number | null;
  project?: ProjectGlimpse;
}
export interface AgreementLine {
  id: string;
  number: string;
  kind: AgreementKind;
  /** Of PROJECT: the broker said yes to what the builder fixed for all brokers (Phase 6.7); its terms never change. */
  offered: boolean;
  state: AgreementState;
  /** This member sent the first one. */
  mine: boolean;
  /** Who has to answer now; null = nobody. */
  turn: 'ME' | 'OTHER' | null;
  other: string;
  property: Glimpse & { cover: string | null };
  /** The newest ones; null for FOR_OWNER. */
  terms: Terms | null;
  at: string;
  answerBy: string | null;
  validUntil: string | null;
}
interface AgreementAct {
  what: string;
  /** Which version. */
  no: number;
  /** null = the date did it, or Aangan (`note` says why). */
  mine: boolean | null;
  at: string;
  note: string | null;
  termsAt: string | null;
  moneyAt: string | null;
}
export interface AgreementRecord extends AgreementLine {
  /** The newest version: an answer names it, so nobody says yes to something he did not see. */
  no: number;
  /** Which version both agreed to. */
  agreedNo: number | null;
  versions: { no: number; mine: boolean; at: string; terms: Terms | null }[];
  acts: AgreementAct[];
  me: string;
  acceptedAt: string | null;
  endedAt: string | null;
  /** Aangan's own line, in every language. */
  line: AanganLine;
}
export interface AgreementFull extends AgreementRecord {
  /** Only while it is active (V4-4). */
  phone: string | null;
  /** The property in full: for the broker while it is active, for the owner of FOR_OWNER while it waits for him. */
  open: ListingFull | null;
  /** For another broker while it is active: as everybody sees a property, so never the address, the papers or anything about its owner (V3-9). */
  lent: (OpenFull & Listed) | null;
  /** A builder's project for his broker while it is active: its page with the brochure; the units come page by page (AgreementsController.units). */
  project: LookedProject | null;
  /** The member's own property, or his own project. */
  listingId: string | null;
  projectId: string | null;
  /** Of WORK, for the company: the page of the vendor's shop, as everybody sees it (Phase 8.5). */
  shop: { id: string; name: string } | null;
  /** Of NEED, only for the broker who sent it: the customer in his book. The other one never hears who it is. */
  customer: { id: string; name: string } | null;
}

export const VERSIONS = { versions: { orderBy: { no: 'desc' } } } as const satisfies Prisma.AgreementInclude;
export type AgreementRow = Prisma.AgreementGetPayload<{ include: typeof VERSIONS }>;
/** The whole record: every version and everything that happened, the first one first. */
export const RECORD = { ...VERSIONS, events: { orderBy: { id: 'asc' } } } as const satisfies Prisma.AgreementInclude;
type VersionRow = AgreementRow['versions'][number];

export const numberText = (n: number): string => `AG-${String(n).padStart(5, '0')}`;
export const glimpse = (l: Glimpse): Glimpse => ({ purpose: l.purpose, form: l.form, type: l.type, city: l.city, area: l.area, bhk: l.bhk, size: l.size, unit: l.unit, price: l.price });
function termsOf(v: VersionRow): Terms | null {
  if (v.feeKind === null || v.fee === null || v.days === null || v.exclusive === null) return null;
  return { feeKind: v.feeKind as FeeKind, fee: Number(v.fee), days: v.days, exclusive: v.exclusive, words: v.words };
}

/** The terms that count: those of both; before that the last ones that were sent. */
export function countedTerms(a: AgreementRow): Terms | null {
  const v = a.versions.find((x) => x.no === a.agreedNo) ?? a.versions[0];
  return v ? termsOf(v) : null;
}

export function agreementLine(a: AgreementRow, userId: string, cover: string | null, now: Date): AgreementLine {
  const newest = a.versions[0];
  const mine = a.fromId === userId;
  const turn = turnOf(a, now);
  return {
    id: a.id,
    number: numberText(a.number),
    kind: a.kind as AgreementKind,
    offered: a.projectOfferId !== null,
    state: agreementState(a, now),
    mine,
    turn: turn === null ? null : turn === userId ? 'ME' : 'OTHER',
    other: mine ? a.toName : a.fromName,
    property: { ...(newest?.property as unknown as Glimpse), cover },
    // Somebody has to answer: what he is asked. Else what counts, never new terms that were refused.
    terms: turn && newest ? termsOf(newest) : countedTerms(a),
    at: a.createdAt.toISOString(),
    answerBy: turn ? (a.answerBy?.toISOString() ?? null) : null,
    validUntil: a.validUntil?.toISOString() ?? null,
  };
}

/** Of one both said yes to: the words that stood there that day, also when Super Admin wrote new ones since. Before that: what stands there now. */
function stoodThere(events: { what: string; line: string | null }[], now: AanganLine): AanganLine {
  const stood = events.filter((e) => e.what === 'ACCEPTED' && e.line).at(-1)?.line;
  if (!stood) return now;
  return [now, AANGAN_LINE].find((words) => LANGS.some((lang) => words[lang] === stood)) ?? { en: stood, hi: stood, gu: stood };
}

/** The whole record as this person reads it (V4-6). */
export function agreementRecord(a: Prisma.AgreementGetPayload<{ include: typeof RECORD }>, userId: string, cover: string | null, now: Date, words: AanganLine): AgreementRecord {
  const line = agreementLine(a, userId, cover, now);
  return {
    ...line,
    no: a.lastNo,
    agreedNo: a.agreedNo,
    versions: a.versions.map((v) => ({ no: v.no, mine: v.byId === userId, at: v.createdAt.toISOString(), terms: termsOf(v) })),
    acts: a.events.map((e) => ({
      what: e.what,
      no: e.no,
      mine: e.byId === null ? null : e.byId === userId,
      at: e.at.toISOString(),
      note: e.note,
      termsAt: e.termsAt?.toISOString() ?? null,
      moneyAt: e.moneyAt?.toISOString() ?? null,
    })),
    me: line.mine ? a.fromName : a.toName,
    acceptedAt: a.acceptedAt?.toISOString() ?? null,
    endedAt: a.endedAt?.toISOString() ?? null,
    line: stoodThere(a.agreedNo === null ? [] : a.events, words),
  };
}
