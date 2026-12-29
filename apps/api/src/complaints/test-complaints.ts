import type { ComplaintEnd, PersonComplaint, ReportReason } from '@aangan/validation';
import { DAY_MS } from '../admin/members.service.js';
import type { TestPerson } from '../agreements/test-agreements.js';
import { timeId } from '../common/crypto.js';
import type { DatabaseService } from '../database/database.service.js';
import { sealTicket } from '../tickets/ticket-shapes.js';

const SYSTEM = { kind: 'system', reason: 'test complaints' } as const;
interface TestReport {
  from: string;
  /** One of his properties that is up. */
  of: string;
  reason: ReportReason;
  note?: string;
}
interface TestComplaint {
  from: string;
  about?: string;
  kind: PersonComplaint;
  words: string;
  /** So many days ago. */
  ago: number;
  /** Sent on to Super Admin, with these words. */
  sentOn?: string;
  /** Decided by the Team Lead. */
  ended?: { outcome: ComplaintEnd; why: string };
}
/** Two about the same property, so that they come as one. */
const REPORTS: TestReport[] = [
  { from: 'Test Customer 2', of: 'Test Customer 4', reason: 'FAKE', note: 'I went there. Another family lives in it and does not sell.' },
  { from: 'Test Customer 3', of: 'Test Customer 4', reason: 'WRONG', note: 'The photos are of another house.' },
  { from: 'Test Customer 4', of: 'Test Broker 2', reason: 'SOLD' },
];
/** One of every kind; one with Super Admin; one that is decided (P7; Phase 9.9). */
const COMPLAINTS: TestComplaint[] = [
  { from: 'Test Customer 3', about: 'Test Vendor 1', kind: 'BEHAVIOUR', words: 'He came two hours late and shouted at my mother when she asked about the price.', ago: 1 },
  { from: 'Test Broker 2', about: 'Test Customer 4', kind: 'SPAM', words: 'He asks about ten properties every day and never answers the phone.', ago: 2 },
  { from: 'Test Vendor 1', kind: 'RATING', words: 'Somebody gave me one star, but I never worked for him.', ago: 1 },
  { from: 'Test Customer 2', about: 'Test Vendor 1', kind: 'BEHAVIOUR', words: 'He wants the whole money before he starts, and says that Aangan told him so.', ago: 3, sentOn: 'He uses our name for money. Please decide what happens with his account.' },
  { from: 'Test Customer 4', about: 'Test Vendor 1', kind: 'SPAM', words: 'He writes to me every evening about his offers.', ago: 9, ended: { outcome: 'WARNED', why: 'He wrote to four customers every day.' } },
];
/** For the follow-up list: an account that waits, free days that end, and free days that are over. */
const DEMOS = { 'Test Vendor 5': 2, 'Test Developer 4': -4 } as const;

/** The complaints of the test accounts, and whom to call; what is there already stays as it is. */
export async function fillTestComplaints(database: DatabaseService, secret: string, people: TestPerson[]): Promise<void> {
  const idOf = (name: string | undefined) => people.find((p) => p.name === name)?.id ?? null;
  await database.run(SYSTEM, async (db) => {
    for (const [name, days] of Object.entries(DEMOS)) {
      const id = idOf(name);
      const demoEndsAt = new Date(Date.now() + days * DAY_MS);
      // Every time anew: free days go on ending.
      if (id) await db.user.updateMany({ where: { id, status: { in: ['DEMO', 'DEMO_EXPIRED'] } }, data: { status: 'DEMO', demoStartedAt: new Date(demoEndsAt.getTime() - 15 * DAY_MS), demoEndsAt } });
    }
    for (const c of COMPLAINTS) {
      const fromId = idOf(c.from);
      const aboutId = idOf(c.about);
      if (!fromId || (c.about && !aboutId)) continue;
      if ((await db.complaint.count({ where: { isTest: true, fromId, aboutId, kind: c.kind } })) > 0) continue;
      const createdAt = new Date(Date.now() - c.ago * DAY_MS);
      const words = sealTicket(secret, c.words);
      const doneAt = c.ended ? new Date(createdAt.getTime() + DAY_MS) : null;
      const lead = idOf('Test Team Lead');
      const ticket = await db.ticket.create({
        data: {
          userId: fromId, isTest: true, category: 'MEMBER', status: doneAt ? 'SOLVED' : 'NEW', device: 'Android phone, Chrome', createdAt, askedAt: createdAt, dueAt: new Date(createdAt.getTime() + 2 * DAY_MS),
          answeredAt: doneAt, waitsSince: doneAt, assignedTo: doneAt && lead,
        },
        select: { id: true },
      });
      await db.ticketMessage.create({ data: { id: timeId(createdAt.getTime()), ticketId: ticket.id, fromId, side: 'MEMBER', wordsEncrypted: words, createdAt }, select: { id: true } });
      if (doneAt) await db.ticketMessage.create({ data: { id: timeId(doneAt.getTime()), ticketId: ticket.id, fromId: lead, side: 'STAFF', event: 'COMPLAINT_DONE', createdAt: doneAt }, select: { id: true } });
      await db.complaint.create({
        data: {
          id: timeId(createdAt.getTime()), kind: c.kind, fromId, aboutId, ticketId: ticket.id, words, createdAt,
          ...(c.sentOn && { sentOnAt: new Date(), sentOnWords: sealTicket(secret, c.sentOn) }),
          ...(c.ended && doneAt && { outcome: c.ended.outcome, doneWords: sealTicket(secret, c.ended.why), doneBy: lead, doneAt }),
        },
        select: { id: true },
      });
    }
  });
  for (const r of REPORTS) {
    const [fromId, ownerId] = [idOf(r.from), idOf(r.of)];
    if (!fromId || !ownerId) continue;
    const listing = await database.run(SYSTEM, async (db) =>
      (await db.listingReport.count({ where: { fromId, listing: { ownerId } } })) > 0 ? null : db.listing.findFirst({ where: { ownerId, isTest: true, status: 'LIVE', heldAt: null, deletedAt: null, offWebsite: false, liveUntil: { gt: new Date() } }, orderBy: { id: 'asc' }, select: { id: true } }),
    );
    // Only a member himself reports.
    if (listing) await database.run({ kind: 'member', userId: fromId, role: 'CUSTOMER' }, (db) => db.listingReport.createMany({ data: [{ id: timeId(), listingId: listing.id, fromId, reason: r.reason, note: r.note }] }));
  }
}
