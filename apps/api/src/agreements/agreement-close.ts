import type { Db } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { LENDS } from './agreement-state.js';

/** Why Aangan or a date closed it, not one of the two; the screen has words for these. */
type CloseReason = 'PROPERTY_REMOVED' | 'PROJECT_REMOVED' | 'OWNER_CHANGED' | 'NETWORK_OUT' | 'PROJECT_OUT' | 'UNPUBLISHED';
const OPEN = { OR: [{ status: { in: ['PENDING', 'COUNTER'] } }, { status: 'ACTIVE', kind: { in: LENDS } }] } satisfies Prisma.AgreementWhereInput;
const NO_TURN = { turnId: null, answerBy: null } as const;

/** The property is gone, or has another owner: nobody shares it any more. Gives everybody who has to hear of it. */
export const closeAgreements = (db: Db, listingIds: string[], why: CloseReason): Promise<string[]> => closeOnes(db, { listingId: { in: listingIds }, ...OPEN }, why);
/** The same for projects of a builder. */
export const closeProjects = (db: Db, projectIds: string[]): Promise<string[]> => closeOnes(db, { projectId: { in: projectIds }, ...OPEN }, 'PROJECT_REMOVED');
/** Taken out of the network: who only asked gets no answer any more; who has it by agreement keeps it until that ends. */
export const closeAsked = (db: Db, offer: { offerId: string } | { projectOfferId: string }): Promise<string[]> => closeOnes(db, { ...offer, status: 'PENDING' }, 'offerId' in offer ? 'NETWORK_OUT' : 'PROJECT_OUT');

async function closeOnes(db: Db, where: Prisma.AgreementWhereInput, why: CloseReason): Promise<string[]> {
  const rows = await db.agreement.findMany({ where, select: { id: true, status: true, lastNo: true, fromId: true, toId: true } });
  if (rows.length === 0) return [];
  const now = new Date();
  const over = (r: { status: string }) => (r.status === 'ACTIVE' ? 'ENDED' : 'WITHDRAWN');
  await db.agreementEvent.createMany({ data: rows.map((r) => ({ agreementId: r.id, no: r.lastNo, what: over(r), note: why, at: now })) });
  for (const status of ['ENDED', 'WITHDRAWN']) await db.agreement.updateMany({ where: { id: { in: rows.filter((r) => over(r) === status).map((r) => r.id) } }, data: { status, endedAt: now, ...NO_TURN } });
  return [...new Set(rows.flatMap((r) => [r.fromId, r.toId]))];
}

/** Writes down what the dates decided meanwhile, so a new agreement about this property (or project) can start. */
export async function settleAgreements(db: Db, about: { listingId: string } | { projectId: string }, now: Date): Promise<void> {
  const rows = await db.agreement.findMany({
    where: { ...about, OR: [{ status: { in: ['PENDING', 'COUNTER'] }, answerBy: { lte: now } }, { status: 'ACTIVE', kind: { in: LENDS }, validUntil: { lte: now } }] },
    select: { id: true, status: true, lastNo: true, answerBy: true, validUntil: true },
  });
  for (const r of rows) {
    const [status, at] = r.status === 'ACTIVE' ? ['ENDED', r.validUntil ?? now] : ['EXPIRED', r.answerBy ?? now];
    await db.agreementEvent.create({ data: { agreementId: r.id, no: r.lastNo, what: status, at } });
    await db.agreement.update({ where: { id: r.id }, data: { status, endedAt: at, ...NO_TURN } });
  }
}

/** The owner reads this draft now: what he reads is what he says yes to, so nothing of it changes. */
export async function ownerReads(db: Db, listingId: string): Promise<boolean> {
  return (await db.agreement.count({ where: { listingId, kind: 'FOR_OWNER', status: 'PENDING', answerBy: { gt: new Date() } } })) > 0;
}
