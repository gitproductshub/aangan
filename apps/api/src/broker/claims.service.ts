import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { AuthMember } from '../auth/auth.service.js';
import { keyedHash } from '../common/crypto.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type DbActor } from '../database/database.service.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';
import type { OpenLine } from '../listings/open-view.js';
import { today } from '../listings/per-day.service.js';
import { marketOf } from '../listings/properties.service.js';
import { openWords } from './broker-book.js';
import { shownPlaces } from './shown-places.js';

/** YOURS = he has him from now on, SAME = he had him already, TAKEN = another broker was first. */
type ClaimState = 'YOURS' | 'SAME' | 'TAKEN';
export interface ClaimAnswer {
  state: ClaimState;
  by: string;
  at: string;
}
export interface ClaimLine {
  id: string;
  /** Who registered him. */
  by: string;
  at: string;
  mine: boolean;
  /** Only his own, and only while he is in his book. */
  customer: { id: string; name: string } | null;
}
export interface CustomerClaimLine {
  id: string;
  at: string;
  /** null = not there any more, or not open for him now. */
  property: OpenLine | null;
}

/** V5-24: so many customers of one broker in one day, also those that were taken: nobody tries out numbers. */
export const MOST_CLAIMS = 30;
/** So many of one property stand on its page. */
const MOST = 50;

/**
 * "Jo broker apna grahak pehle register kare, grahak uska" (V3-9, V4-8; Phase 5.8). The database decides who was first and says no more than his name and the time;
 * the number of a customer stands there only as a keyed hash of this one property.
 */
@Injectable()
export class ClaimsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
  ) {}

  /** `may` = he sells this property; `total` = all of them, `items` the newest. */
  async list(member: AuthMember, listingId: string): Promise<{ may: boolean; total: number; items: ClaimLine[] }> {
    mayAdd(member);
    return this.database.run(marketOf(member), async (db) => {
      const [rights] = await db.$queryRaw<{ may: boolean; total: bigint }[]>`SELECT may_claim(${listingId}::uuid) AS may, (SELECT count(*) FROM claims_of(${listingId}::uuid)) AS total`;
      if (!rights?.may) return { may: false, total: 0, items: [] };
      const rows = await db.$queryRaw<{ id: string; broker_id: string; broker_name: string; at: Date }[]>`SELECT * FROM claims_of(${listingId}::uuid) ORDER BY at DESC, id DESC LIMIT ${MOST}`;
      const own = await db.customerClaim.findMany({ where: { id: { in: rows.filter((r) => r.broker_id === member.userId).map((r) => r.id) }, customer: { deletedAt: null } }, select: { id: true, customer: { select: { id: true, nameEncrypted: true } } } });
      const customers = new Map(own.map((c) => [c.id, c.customer && { id: c.customer.id, name: openWords(this.config.hashSecret, c.customer.nameEncrypted) ?? '' }]));
      return { may: true, total: Number(rights.total), items: rows.map((r) => ({ id: r.id, by: r.broker_name, at: r.at.toISOString(), mine: r.broker_id === member.userId, customer: customers.get(r.id) ?? null })) };
    });
  }

  /** For which properties he registered this customer. */
  async ofCustomer(member: AuthMember, customerId: string): Promise<{ items: CustomerClaimLine[] }> {
    mayAdd(member);
    return this.database.run(marketOf(member), async (db) => {
      const rows = await db.customerClaim.findMany({ where: { customerId, brokerId: member.userId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: MOST, select: { id: true, listingId: true, createdAt: true } });
      const properties = await shownPlaces(db, this.config.hashSecret, member, rows);
      return { items: rows.map((r) => ({ id: r.id, at: r.createdAt.toISOString(), property: properties.get(r.listingId) ?? null })) };
    });
  }

  async register(member: AuthMember, listingId: string, customerId: string): Promise<ClaimAnswer> {
    mayAdd(member);
    return this.claim(marketOf(member), listingId, customerId);
  }

  /** As this broker: the database gives him only customers of his own book. */
  async claim(broker: DbActor, listingId: string, customerId: string): Promise<ClaimAnswer> {
    return this.database.run(broker, async (db) => {
      const customer = await db.brokerCustomer.findFirst({ where: { id: customerId, deletedAt: null }, select: { phoneEncrypted: true } });
      if (!customer) throw refuse('CUSTOMER_GONE', HttpStatus.NOT_FOUND);
      const phone = openWords(this.config.hashSecret, customer.phoneEncrypted);
      if (!phone) throw refuse('CUSTOMER_NO_PHONE', HttpStatus.CONFLICT);
      const key = keyedHash(this.config.hashSecret, 'customer-claim', `${listingId} ${phone.slice(-10)}`);
      const [answer] = await db.$queryRaw<{ state: ClaimState | 'GONE' | 'FULL'; by_name: string; at: Date }[]>`SELECT * FROM customer_claim(${listingId}::uuid, ${customerId}::uuid, ${key}, ${today(new Date())}, ${MOST_CLAIMS}::int)`;
      if (!answer || answer.state === 'GONE') throw refuse('LISTING_GONE', HttpStatus.CONFLICT);
      if (answer.state === 'FULL') throw refuse('CLAIMS_FULL', HttpStatus.CONFLICT);
      return { state: answer.state, by: answer.by_name, at: answer.at.toISOString() };
    });
  }
}
