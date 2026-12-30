import type { AgreementKindName } from '@aangan/validation';
import type { Prisma } from '../generated/prisma/client.js';

/**
 * How an agreement stands (V4-5; Phase 3.9). Stored: what somebody did. "No answer in time" and "its days are over" come from the dates
 * here, so nothing has to run at midnight and no server that sleeps can forget one (like listings/listing-life.ts).
 */
export type AgreementKind = AgreementKindName;
/** A property between two brokers: given to this one by name (V3-8), or out of the Broker Network (V3-9). */
export const SHARES: string[] = ['BROKER_BROKER', 'NETWORK'] satisfies AgreementKind[];
/** Every kind between two brokers, also what a customer looks for (NEED, V4-2; Phase 5.8: it has no property). The commission is a part of the giver's own. */
export const BROKERS: string[] = [...SHARES, 'NEED'];
/** They run for some days, with a commission: an owner to a broker (V3-5), a broker to a broker, a builder's project to a broker (V4-2; Phase 6.6), the work on it to a vendor (Phase 6.8). */
export const LENDS: string[] = ['OWNER_BROKER', ...BROKERS, 'PROJECT', 'WORK'];
/** DONE = the owner confirmed what was written for him: nothing goes on after it. */
export type AgreementState = 'PENDING' | 'COUNTER' | 'ACTIVE' | 'DONE' | 'REJECTED' | 'EXPIRED' | 'WITHDRAWN' | 'ENDED';
/** The four lists of "My agreements" (V4-6). */
export const AGREEMENT_TABS = ['waiting', 'sent', 'active', 'old'] as const;
export type AgreementTab = (typeof AGREEMENT_TABS)[number];

const DAY = 24 * 3_600_000;
/** V4-5: 7 days to answer, until Super Admin chooses another number (`AgreementRulesService`). */
export const ANSWER_DAYS = 7;
export const answerUntil = (now: Date, days = ANSWER_DAYS): Date => new Date(now.getTime() + days * DAY);
export const validUntil = (now: Date, days: number): Date => new Date(now.getTime() + days * DAY);

interface Row {
  kind: string;
  status: string;
  turnId: string | null;
  answerBy: Date | null;
  validUntil: Date | null;
}
export function agreementState(a: Row, now: Date): AgreementState {
  if (a.status === 'ACTIVE') return a.kind === 'FOR_OWNER' ? 'DONE' : a.validUntil && a.validUntil > now ? 'ACTIVE' : 'ENDED';
  if (a.status === 'PENDING' || a.status === 'COUNTER') return a.answerBy && a.answerBy > now ? a.status : 'EXPIRED';
  return a.status as AgreementState;
}
/** Who has to answer now: also for a change of the terms while the agreement goes on. */
export function turnOf(a: Row, now: Date): string | null {
  return ['PENDING', 'COUNTER', 'ACTIVE'].includes(agreementState(a, now)) && a.answerBy && a.answerBy > now ? a.turnId : null;
}

/** Said no to, taken back, no answer in time, ended, or its days are over; a confirmed FOR_OWNER too: nothing goes on after it. */
const over = (now: Date): Prisma.AgreementWhereInput => ({
  OR: [{ status: { in: ['REJECTED', 'EXPIRED', 'WITHDRAWN', 'ENDED'] } }, { status: { in: ['PENDING', 'COUNTER'] }, answerBy: { lte: now } }, { status: 'ACTIVE', OR: [{ kind: 'FOR_OWNER' }, { validUntil: { lte: now } }] }],
});
const unanswered = (now: Date) => ({ status: { in: ['PENDING', 'COUNTER'] }, answerBy: { gt: now } });
export const running = (now: Date) => ({ status: 'ACTIVE', kind: { in: LENDS }, validUntil: { gt: now } });
/** Super Admin's lists: every agreement is in exactly one. */
export const STANDS = ['waiting', 'active', 'old'] as const;
export type Stand = (typeof STANDS)[number];
export const standWhere = (stand: Stand, now: Date): Prisma.AgreementWhereInput => (stand === 'waiting' ? unanswered(now) : stand === 'active' ? running(now) : over(now));

/** The same rules as questions to the database. */
export function tabWhere(tab: AgreementTab, userId: string, now: Date): Prisma.AgreementWhereInput {
  const mine = { OR: [{ fromId: userId }, { toId: userId }] };
  const open = unanswered(now);
  const active = running(now);
  switch (tab) {
    case 'waiting':
      return { AND: [{ turnId: userId }, { OR: [open, { ...active, answerBy: { gt: now } }] }] };
    case 'sent':
      return { AND: [mine, open, { turnId: { not: userId } }] };
    case 'active':
      return { AND: [mine, active] };
    default:
      return { AND: [mine, over(now)] };
  }
}
