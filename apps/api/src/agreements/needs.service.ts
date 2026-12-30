import { HttpStatus, Injectable } from '@nestjs/common';
import { isAgreementWords, type ListingPurpose } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { DatabaseService } from '../database/database.service.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';
import { names } from '../listings/listing-view.js';
import { today } from '../listings/per-day.service.js';
import { marketOf } from '../listings/properties.service.js';
import { LiveEvents } from '../live/live-events.js';
import { AgreementRulesService } from './agreement-rules.service.js';
import { type AgreementState, agreementState } from './agreement-state.js';
import { type Glimpse, numberText, type Terms } from './agreement-view.js';
import { fits, makeAgreement, MOST_A_DAY, type Ticks } from './agreements.service.js';
import { BrokersService } from './brokers.service.js';
import { openNeeds, ownCustomer, type WantRow } from './needs-of.js';

/** To whom a customer's wish went, for his own broker. */
export interface NeedLine {
  /** The agreement. */
  id: string;
  number: string;
  name: string;
  state: AgreementState;
  at: string;
}
/** So many of one customer stand on his page; far more than anybody sends. */
const MOST = 50;

/** What he looks for, and nothing else: not who he is, not that there is a number (V3-9). null = nothing is written down that somebody could look for. */
export function wantOf(row: Pick<WantRow, 'purpose' | 'type' | 'areaText' | 'bhk' | 'max'>): Glimpse | null {
  const { purpose, type, areaText, bhk, max } = row;
  if ((!type && !areaText && !bhk) || !isAgreementWords(areaText ?? '')) return null;
  return { purpose: purpose as ListingPurpose, form: null, type: type && names(type), city: null, area: areaText ? { en: areaText, hi: null, gu: null } : null, bhk, size: null, unit: null, price: max === null ? null : Number(max) };
}

/** "Grahak ki requirement dusre dalal ko bhej sake" (P4 Network, V4-2; Phase 5.8): by the same agreement as everything between two brokers. */
@Injectable()
export class NeedsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly brokers: BrokersService,
    private readonly live: LiveEvents,
    private readonly rules: AgreementRulesService,
  ) {}

  /** The newest first, also those that are over: "kisne grahak diya, kab, kisko" stays. */
  async of(member: AuthMember, customerId: string): Promise<{ items: NeedLine[] }> {
    mayAdd(member);
    const now = new Date();
    return this.database.run(marketOf(member), async (db) => {
      await ownCustomer(db, member, customerId);
      const rows = await db.customerNeed.findMany({ where: { customerId, brokerId: member.userId, agreement: { fromId: member.userId } }, orderBy: { agreementId: 'desc' }, take: MOST, include: { agreement: true } });
      return { items: rows.map(({ agreement: a }) => ({ id: a.id, number: numberText(a.number), name: a.toName, state: agreementState(a, now), at: a.createdAt.toISOString() })) };
    });
  }

  async send(member: AuthMember, input: { customerId: string; pick: string; terms: Terms; ticks: Ticks }): Promise<{ id: string }> {
    mayAdd(member);
    const rules = await this.rules.forNew('NEED');
    const toId = await this.brokers.open(member, input.pick);
    const now = new Date();
    const made = await this.database.run(marketOf(member), async (db) => {
      // One at a time per broker, so two taps never send the same twice.
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`needs:${member.userId}`}, 0))`;
      const about = wantOf(await ownCustomer(db, member, input.customerId));
      if (!about) throw refuse('NEED_EMPTY', HttpStatus.CONFLICT);
      fits('NEED', input.terms, about.purpose);
      if ((await openNeeds(db, member, input.customerId, now)).includes(toId)) throw refuse('AGREEMENT_OPEN', HttpStatus.CONFLICT);
      if ((await db.agreement.count({ where: { fromId: member.userId, createdAt: { gte: today(now) } } })) >= MOST_A_DAY) throw refuse('AGREEMENT_DAY_FULL', HttpStatus.CONFLICT);
      const { id } = await makeAgreement(db, member, { kind: 'NEED', about, toId, terms: input.terms, ticks: input.ticks }, rules, now);
      await db.customerNeed.create({ data: { agreementId: id, brokerId: member.userId, customerId: input.customerId } });
      return { id };
    });
    this.live.tell(toId, 'agreements');
    return made;
  }
}
