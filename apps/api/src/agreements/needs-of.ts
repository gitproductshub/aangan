import { HttpStatus } from '@nestjs/common';
import type { AuthMember } from '../auth/auth.service.js';
import type { Db } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { refuse } from '../listings/listing-refusal.js';

const TYPE = { type: true } as const satisfies Prisma.BrokerCustomerInclude;
export type WantRow = Prisma.BrokerCustomerGetPayload<{ include: typeof TYPE }>;

/** Somebody in the book of this broker. */
export async function ownCustomer(db: Db, member: AuthMember, id: string): Promise<WantRow> {
  const row = await db.brokerCustomer.findFirst({ where: { id, brokerId: member.userId, deletedAt: null }, include: TYPE });
  if (!row) throw refuse('CUSTOMER_GONE', HttpStatus.NOT_FOUND);
  return row;
}
/** The brokers who have this wish now, or were asked. */
export async function openNeeds(db: Db, member: AuthMember, customerId: string, now: Date): Promise<string[]> {
  const rows = await db.customerNeed.findMany({
    where: { customerId, brokerId: member.userId, agreement: { OR: [{ status: { in: ['PENDING', 'COUNTER'] }, answerBy: { gt: now } }, { status: 'ACTIVE', validUntil: { gt: now } }] } },
    select: { agreement: { select: { toId: true } } },
  });
  return rows.map((r) => r.agreement.toId);
}
