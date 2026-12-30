import { HttpStatus, Injectable } from '@nestjs/common';
import type { ListingPurpose } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { newInviteCode } from '../auth/demo-invite.js';
import { DatabaseService } from '../database/database.service.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';
import { MyListingsService } from '../listings/my-listings.service.js';
import { LiveEvents } from '../live/live-events.js';
import { AgreementRulesService } from './agreement-rules.service.js';

/** One link of the owner, and how far it is. */
export interface HelpAsked {
  id: string;
  code: string;
  /** OPEN = nobody took it yet; SENT = it waits for the owner's yes. */
  state: 'OPEN' | 'WRITING' | 'SENT';
  helper: string | null;
  until: string;
  agreementId: string | null;
}
/** What somebody sees who opens the link. */
export interface HelpOffer {
  owner: string;
  /** OWN = his own link; GONE = it does not work (any more). */
  state: 'OPEN' | 'MINE' | 'OWN' | 'GONE';
  listingId: string | null;
}
const MOST_OPEN = 5;
const DAY = 24 * 3_600_000;
const LINK_DAYS = 7;
const SYSTEM = { kind: 'system', reason: 'the link "add a property for me"' } as const;
const GONE: HelpOffer = { owner: '', state: 'GONE', listingId: null };

/** "Add a property for me" (P5 Extra; Phase 3.9): the owner sends a link, somebody writes the property for him, he confirms it. */
@Injectable()
export class HelpingService {
  constructor(
    private readonly database: DatabaseService,
    private readonly listings: MyListingsService,
    private readonly live: LiveEvents,
    private readonly rules: AgreementRulesService,
  ) {}

  async asked(member: AuthMember): Promise<HelpAsked[]> {
    mayAdd(member);
    const now = new Date();
    return this.database.run(actorOf(member), async (db) => {
      const rows = await db.helperLink.findMany({ where: { ownerId: member.userId, ...working(now) }, orderBy: { id: 'desc' }, take: MOST_OPEN, include: { agreement: { select: { status: true, answerBy: true } } } });
      return rows.map((r) => {
        const sent = r.agreement?.status === 'PENDING' && r.agreement.answerBy !== null && r.agreement.answerBy > now;
        return { id: r.id, code: r.code, state: sent ? 'SENT' : r.helperId ? 'WRITING' : 'OPEN', helper: r.helperName, until: r.until.toISOString(), agreementId: sent ? r.agreementId : null };
      });
    });
  }

  async ask(member: AuthMember): Promise<{ code: string }> {
    mayAdd(member);
    await this.rules.forNew('FOR_OWNER');
    const now = new Date();
    return this.database.run(actorOf(member), async (db) => {
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`helping:${member.userId}`}, 0))`;
      if ((await db.helperLink.count({ where: { ownerId: member.userId, ...working(now) } })) >= MOST_OPEN) throw refuse('HELP_FULL', HttpStatus.CONFLICT);
      return db.helperLink.create({ data: { code: newInviteCode(), ownerId: member.userId, until: new Date(now.getTime() + LINK_DAYS * DAY) }, select: { code: true } });
    });
  }

  /** The owner does not want it any more. What the helper wrote stays his draft, but it can not be sent. */
  async stop(member: AuthMember, id: string): Promise<void> {
    mayAdd(member);
    const helper = await this.database.run(actorOf(member), async (db) => {
      const link = await db.helperLink.findFirst({ where: { id, ownerId: member.userId, closedAt: null }, select: { helperId: true, listingId: true } });
      if (!link) throw refuse('HELP_GONE', HttpStatus.NOT_FOUND);
      // Sent already: it is answered there, with yes or no.
      if (link.listingId && (await db.agreement.count({ where: { listingId: link.listingId, status: 'PENDING', answerBy: { gt: new Date() } } })) > 0) throw refuse('AGREEMENT_OPEN', HttpStatus.CONFLICT);
      await db.helperLink.update({ where: { id }, data: { closedAt: new Date() } });
      return link.helperId;
    });
    if (helper) this.live.tell(helper, 'listings');
  }

  async look(member: AuthMember, code: string): Promise<HelpOffer> {
    mayAdd(member);
    const link = await this.database.run(SYSTEM, (db) => db.helperLink.findFirst({ where: { code, isTest: member.test !== null, ...working(new Date()) } }));
    if (!link) return GONE;
    if (link.ownerId === member.userId) return { owner: link.ownerName, state: 'OWN', listingId: null };
    if (!link.helperId) return { owner: link.ownerName, state: 'OPEN', listingId: null };
    return link.helperId === member.userId ? { owner: link.ownerName, state: 'MINE', listingId: link.listingId } : GONE;
  }

  /** The first tap: the link belongs to this helper now, and the draft is his until the owner says yes. */
  async start(member: AuthMember, code: string, input: { purpose: ListingPurpose; typeId: string }): Promise<{ id: string }> {
    const offer = await this.look(member, code);
    if (offer.listingId) return { id: offer.listingId };
    if (offer.state !== 'OPEN' && offer.state !== 'MINE') throw refuse('HELP_GONE', HttpStatus.CONFLICT);
    await this.rules.forNew('FOR_OWNER');
    // Nobody but the owner and Aangan may read a link that is not taken yet, so the server itself gives it to the first one.
    const { count } = await this.database.run(SYSTEM, (db) => db.helperLink.updateMany({ where: { code, closedAt: null, listingId: null, OR: [{ helperId: null }, { helperId: member.userId }] }, data: { helperId: member.userId } }));
    if (count === 0) return this.made(member, code);
    const { id } = await this.listings.start(member, input, true);
    const ownerId = await this.database.run(actorOf(member), async (db) => {
      const { count: set } = await db.helperLink.updateMany({ where: { code, helperId: member.userId, listingId: null, closedAt: null }, data: { listingId: id } });
      return set === 0 ? null : (await db.helperLink.findUnique({ where: { code }, select: { ownerId: true } }))?.ownerId;
    });
    if (!ownerId) {
      // Two taps at the same moment: the other one made it.
      await this.listings.remove(member, id);
      return this.made(member, code);
    }
    this.live.tell(ownerId, 'agreements');
    return { id };
  }

  /** The property a second tap finds already made by the first one; none = the link is over, or somebody else has it. */
  private async made(member: AuthMember, code: string): Promise<{ id: string }> {
    const { listingId } = await this.look(member, code);
    if (!listingId) throw refuse('HELP_GONE', HttpStatus.CONFLICT);
    return { id: listingId };
  }
}

/** Not over: taken by somebody, or still open to take. */
const working = (now: Date) => ({ closedAt: null, OR: [{ helperId: { not: null } }, { until: { gt: now } }] });
