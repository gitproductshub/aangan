import type { TicketCategory, TicketPriority, TicketState } from '@aangan/validation';
import type { TestPerson } from '../agreements/test-agreements.js';
import { numberText } from '../agreements/agreement-view.js';
import { timeId } from '../common/crypto.js';
import type { DatabaseService } from '../database/database.service.js';
import { sealTicket } from './ticket-shapes.js';

const HOUR = 3_600_000;
interface Said {
  /** Who: the member himself, or one of the team. */
  by: 'MEMBER' | 'Test Support Agent 1' | 'Test Support Agent 2' | 'Test Team Lead';
  words?: string;
  event?: string;
  detail?: string;
  /** Only the team reads it. */
  internal?: true;
}
interface TestTicket {
  /** Null: somebody without an account, from the website. */
  from: string | null;
  source: 'APP' | 'ERROR' | 'WEBSITE' | 'CALL' | 'WHATSAPP';
  category: TicketCategory;
  priority?: TicketPriority;
  status: TicketState;
  with?: Said['by'];
  /** So many hours ago; each word comes half an hour after the one before. */
  ago: number;
  /** The first answer is due so many hours from now (below 0 = late). */
  due?: number;
  stars?: number;
  /** Somebody else has to look at it. */
  sentTo?: 'ADMIN' | 'DEVELOPER';
  screen?: string;
  errorCode?: string;
  /** Staff ask to read his newest agreement (V4-6; Phase 9.11): `detail` of the word gets its number. */
  agreement?: true;
  said: Said[];
}
/** One ticket of every state, with answers, notes of the team and stars (P7; Phase 9.3). */
const TICKETS: TestTicket[] = [
  { from: 'Test Customer 2', source: 'APP', category: 'LISTING', status: 'NEW', ago: 2, due: 20, screen: '/app/listings', said: [{ by: 'MEMBER', words: 'The photos of my property do not come up on my phone. I tapped "Add photos", then the circle turned for a long time.' }] },
  { from: 'Test Broker 1', source: 'APP', category: 'PAYMENT', priority: 'URGENT', status: 'NEW', ago: 30, due: -5, screen: '/app/plan', said: [{ by: 'MEMBER', words: 'My customer comes at 5 o\'clock and I cannot see the plan page. Please help quickly.' }] },
  { from: 'Test Vendor 1', source: 'ERROR', category: 'OTHER', status: 'NEW', ago: 5, due: 17, screen: '/app/services', errorCode: 'test-1a2b3c4d', said: [{ by: 'MEMBER', words: 'This screen showed an error when I changed my rates.' }] },
  { from: null, source: 'WEBSITE', category: 'OTHER', status: 'NEW', ago: 8, due: 12, said: [{ by: 'MEMBER', words: 'I want to sell my farm land near Junagadh. How do I put it on Aangan?' }] },
  { from: 'Test Customer 3', source: 'APP', category: 'LOGIN', status: 'OPEN', with: 'Test Support Agent 1', ago: 26, screen: '/app/account', said: [{ by: 'MEMBER', words: 'I have a new phone. The code does not come to my email.' }, { by: 'Test Support Agent 1', words: 'Please look in the spam folder of your email too. We check it from our side.' }, { by: 'Test Support Agent 1', words: 'Email works, the code went out twice today. Ask for the second address.', internal: true }] },
  { from: 'Test Builder 1', source: 'APP', category: 'LISTING', status: 'WAITING', with: 'Test Support Agent 1', ago: 50, screen: '/app/projects', said: [{ by: 'MEMBER', words: 'The map of my project shows the wrong place.' }, { by: 'Test Support Agent 1', words: 'Please send us the link of the right place from the map of your phone.' }] },
  // The same person twice, to try "Duplicate"; and one that Super Admin has to look at (Phase 9.4).
  { from: 'Test Customer 2', source: 'APP', category: 'OTHER', status: 'NEW', ago: 1, due: 21, screen: '/app/listings', said: [{ by: 'MEMBER', words: 'I wrote before: the photos still do not come up.' }] },
  { from: 'Test Customer 3', source: 'APP', category: 'PAYMENT', status: 'OPEN', with: 'Test Support Agent 1', ago: 9, sentTo: 'ADMIN', screen: '/app/plan', said: [{ by: 'MEMBER', words: 'I paid for the wrong plan. Can I get my money back?' }, { by: 'Test Support Agent 1', words: 'Thank you for telling us. We ask and write to you here.' }, { by: 'Test Support Agent 1', event: 'SENT_ON', detail: 'ADMIN', words: 'He asks for his money. Only you decide that.', internal: true }] },
  { from: 'Test Developer 1', source: 'WHATSAPP', category: 'DEMO', status: 'OPEN', with: 'Test Support Agent 2', ago: 6, due: 15, said: [{ by: 'Test Support Agent 2', event: 'BY_WHATSAPP', words: 'Wants to know what happens to his plots after the demo ends.' }] },
  { from: 'Test Broker 2', source: 'APP', category: 'FAKE', priority: 'URGENT', status: 'OPEN', with: 'Test Team Lead', ago: 20, screen: '/app/find', said: [{ by: 'MEMBER', words: 'Somebody put my property with other photos and a lower price.' }, { by: 'Test Team Lead', event: 'GIVEN', detail: 'Test Team Lead', internal: true }, { by: 'Test Team Lead', words: 'Thank you for telling us. We look at both and write to you today.' }] },
  { from: 'Test Customer 4', source: 'CALL', category: 'LISTING', status: 'SOLVED', with: 'Test Support Agent 1', ago: 48, stars: 5, said: [{ by: 'Test Support Agent 1', event: 'BY_CALL', words: 'Did not find where to change the price. Told him on the phone.' }, { by: 'Test Support Agent 1', event: 'SOLVED' }, { by: 'MEMBER', event: 'RATED', detail: '5' }] },
  { from: 'Test Vendor 2', source: 'APP', category: 'LOGIN', status: 'CLOSED', with: 'Test Support Agent 2', ago: 240, stars: 3, screen: '/app/account', said: [{ by: 'MEMBER', words: 'Two-step login asks for a code that I do not have.' }, { by: 'Test Support Agent 2', words: 'Use one of your backup codes, then set the authenticator again on your new phone.' }, { by: 'Test Support Agent 2', event: 'SOLVED' }, { by: 'MEMBER', event: 'RATED', detail: '3' }] },
  { from: 'Test Broker 1', source: 'CALL', category: 'OTHER', status: 'OPEN', with: 'Test Support Agent 1', ago: 4, sentTo: 'ADMIN', agreement: true, said: [{ by: 'Test Support Agent 1', event: 'BY_CALL', words: 'Says the other side does not keep to the agreement about the commission.' }, { by: 'Test Support Agent 1', event: 'AGREEMENT_ASKED', words: 'I have to read what both agreed to.', internal: true }] },
];
const CONTACT = { name: 'Test Visitor', phone: '+911000000099', email: 'visitor@test.aangan.invalid' };

/** The tickets of the test accounts; what is there already stays as it is. */
export async function fillTestTickets(database: DatabaseService, secret: string, people: TestPerson[]): Promise<void> {
  const idOf = (name: string | null) => people.find((p) => p.name === name)?.id ?? null;
  await database.run({ kind: 'system', reason: 'test tickets' }, async (db) => {
    for (const t of TICKETS) {
      const userId = idOf(t.from);
      if (t.from && !userId) continue;
      if ((await db.ticket.count({ where: { isTest: true, userId, source: t.source, category: t.category } })) > 0) continue;
      const paper = t.agreement && userId ? await db.agreement.findFirst({ where: { isTest: true, OR: [{ fromId: userId }, { toId: userId }] }, orderBy: { number: 'desc' }, select: { id: true, number: true } }) : null;
      if (t.agreement && !paper) continue;
      const at = (step: number) => new Date(Date.now() - t.ago * HOUR + (step * HOUR) / 2);
      const answered = t.due === undefined;
      const over = t.status === 'SOLVED' || t.status === 'CLOSED';
      const { id } = await db.ticket.create({
        data: {
          userId,
          isTest: true,
          contactEncrypted: userId ? null : sealTicket(secret, JSON.stringify(CONTACT)),
          source: t.source,
          category: t.category,
          priority: t.priority ?? 'NORMAL',
          status: t.status,
          screen: t.screen,
          errorCode: t.errorCode,
          device: t.source === 'APP' || t.source === 'ERROR' ? 'Android phone, Chrome' : null,
          assignedTo: idOf(t.with ?? null),
          askedAt: at(0),
          dueAt: new Date(Date.now() + (t.due ?? 1 - t.ago) * HOUR),
          answeredAt: answered ? at(1) : null,
          waitsSince: over || t.status === 'WAITING' ? at(t.said.length) : null,
          closedAt: t.status === 'CLOSED' ? new Date(at(0).getTime() + 8 * 24 * HOUR) : null,
          escalatedTo: t.sentTo,
          escalatedAt: t.sentTo ? at(t.said.length) : null,
          stars: t.stars,
          starsAt: t.stars ? at(t.said.length) : null,
          unread: answered && !over,
          createdAt: at(0),
        },
        select: { id: true },
      });
      if (paper) await db.agreementAsk.create({ data: { ticketId: id, agreementId: paper.id, number: paper.number, askedBy: idOf(t.with ?? null), askedAt: at(1) } });
      for (const [i, s] of t.said.entries()) {
        const member = s.by === 'MEMBER';
        await db.ticketMessage.create({ data: { id: timeId(at(i).getTime()), ticketId: id, fromId: member ? userId : idOf(s.by), side: member ? 'MEMBER' : 'STAFF', internal: s.internal ?? false, event: s.event, detail: s.event === 'AGREEMENT_ASKED' && paper ? numberText(paper.number) : s.detail, wordsEncrypted: s.words ? sealTicket(secret, s.words) : null, createdAt: at(i) } });
      }
    }
  });
}
