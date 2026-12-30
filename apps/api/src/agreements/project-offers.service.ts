import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { NETWORK_GLIMPSE } from '@aangan/validation';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db, type DbActor } from '../database/database.service.js';
import type { Prisma, ProjectOffer } from '../generated/prisma/client.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';
import { today } from '../listings/per-day.service.js';
import { marketOf } from '../listings/properties.service.js';
import { LiveEvents } from '../live/live-events.js';
import { type LookedProject, lookedProject, PROJECT_FULL, PROJECT_LINE, projectFull, projectLine, type ProjectLine } from '../projects/project-view.js';
import { unitsOf } from '../projects/unit-view.js';
import { closeAsked, settleAgreements } from './agreement-close.js';
import { AgreementRulesService } from './agreement-rules.service.js';
import { answerUntil } from './agreement-state.js';
import type { Terms } from './agreement-view.js';
import { fits, MOST_A_DAY, projectIsUp, said, type Ticks } from './agreements.service.js';
import { wholeNetwork } from './network.service.js';
import { chosenOf, freeUnits, offerTerms, ownProject, projectGlimpse } from './project-shares.service.js';

/** One project that its builder gives to every broker, on fixed terms (V4-2). `id` = the offer. */
export interface NetworkProject {
  project: ProjectLine;
  /** The company. */
  from: string;
  id: string;
  terms: Terms;
  /** So many units it is about; null = all. */
  units: number | null;
  since: string;
  /** This broker asked for it, or has it: that agreement. */
  agreement: { id: string; active: boolean } | null;
}
/** Its page before the yes: what everybody may see of a project. */
export interface NetworkProjectPage extends NetworkProject {
  page: LookedProject;
}
/** All that a broker is told in the demo (V3-11): how many there are, and a few without the company. */
export interface ProjectsGlimpse {
  total: number;
  items: ProjectLine[];
}
const SYSTEM: DbActor = { kind: 'system', reason: 'projects for all brokers' };
const OPEN = ['PENDING', 'COUNTER', 'ACTIVE'];

/**
 * "Sab brokers ko diya project, broker Interested" (V4-2; Phase 6.7): the builder fixes the terms once for every broker of Aangan; the one who is interested
 * says yes to exactly these, then the builder says yes to that broker. Before that nothing is shared but what everybody may see.
 */
@Injectable()
export class ProjectOffersService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly live: LiveEvents,
    private readonly rules: AgreementRulesService,
  ) {}

  /** For all brokers from now on. A builder in the demo gives only to one or two (V3-11). */
  async open(member: AuthMember, projectId: string, { unitIds, terms, ticks }: { unitIds: string[] | null; terms: Terms; ticks: Ticks }): Promise<{ id: string }> {
    mayAdd(member);
    if (member.status !== 'ACTIVE') throw refuse('NETWORK_DEMO', HttpStatus.FORBIDDEN);
    const { line } = await this.rules.forNew('PROJECT');
    fits('PROJECT', terms, 'SELL');
    const now = new Date();
    return this.database.run(marketOf(member), async (db) => {
      await oneOffer(db, projectId);
      const row = await ownProject(db, projectId);
      if (row.status !== 'LIVE' || !(await projectIsUp(db, projectId))) throw refuse('PROJECT_GONE', HttpStatus.CONFLICT);
      if ((await db.projectOffer.count({ where: { projectId, endedAt: null } })) > 0) throw refuse('OFFER_CHANGED', HttpStatus.CONFLICT);
      const chosen = chosenOf(await freeUnits(db, projectId), unitIds);
      const { feeKind, fee, days, words } = terms;
      const made = await db.projectOffer.create({ data: { projectId, ownerId: member.userId, unitIds: chosen?.map((u) => u.id) ?? [], feeKind, fee, days, words, ...said(ticks, line, now) }, select: { id: true } });
      await this.log(db, member, projectId, { on: true, feeKind, fee, days, units: chosen?.length ?? null });
      return made;
    });
  }

  /** Not for all any more: who only asked hears that it is over; who has it by agreement keeps it until that ends. */
  async close(member: AuthMember, projectId: string): Promise<void> {
    mayAdd(member);
    const others = await this.database.run(marketOf(member), async (db) => {
      await oneOffer(db, projectId);
      await ownProject(db, projectId);
      const [offer] = await db.projectOffer.updateManyAndReturn({ where: { projectId, ownerId: member.userId, endedAt: null }, data: { endedAt: new Date() }, select: { id: true } });
      if (!offer) throw refuse('OFFER_CHANGED', HttpStatus.CONFLICT);
      await this.log(db, member, projectId, { on: false });
      return closeAsked(db, { projectOfferId: offer.id });
    });
    for (const who of others) if (who !== member.userId) this.live.tell(who, 'agreements');
  }

  async list(member: AuthMember, page: ListQuery): Promise<ListPage<NetworkProject>> {
    wholeNetwork(member);
    return this.database.run(marketOf(member), async (db) => {
      const found = await readListPage(member.role, page, 'desc', ({ where, ...rest }) => db.projectOffer.findMany({ where: { AND: [UP, where] }, ...rest }), () => db.projectOffer.count({ where: UP }));
      return { ...found, items: await this.lines(db, member, found.items) };
    });
  }

  async one(member: AuthMember, projectId: string): Promise<NetworkProjectPage> {
    wholeNetwork(member);
    return this.database.run(marketOf(member), async (db) => {
      const offer = await db.projectOffer.findFirst({ where: { projectId, ...UP } });
      const [line] = offer ? await this.lines(db, member, [offer]) : [];
      if (!line) throw refuse('OFFER_CHANGED', HttpStatus.NOT_FOUND);
      const page = await this.database.run(SYSTEM, async (all) => {
        const row = await all.project.findUniqueOrThrow({ where: { id: projectId }, include: PROJECT_FULL });
        return lookedProject(await projectFull(all, this.config.hashSecret, row));
      });
      return { ...line, page: { ...page, files: page.files.filter((f) => f.kind !== 'BROCHURE') } };
    });
  }

  /** Of a demo: the number and a few of them. What is left out here never reaches the phone. */
  async glimpse(member: AuthMember): Promise<ProjectsGlimpse> {
    mayAdd(member);
    return this.database.run(marketOf(member), async (db) => {
      const rows = await db.projectOffer.findMany({ where: UP, orderBy: { id: 'desc' }, take: NETWORK_GLIMPSE, select: { projectId: true } });
      const projects = await this.projects(rows.map((r) => r.projectId));
      return { total: await db.projectOffer.count({ where: UP }), items: rows.flatMap((r) => projects.get(r.projectId)?.line ?? []) };
    });
  }

  /** "I am interested": yes to the terms that stand there; then the builder says yes. */
  async interested(member: AuthMember, projectId: string, offerId: string, ticks: Ticks): Promise<{ id: string }> {
    wholeNetwork(member);
    const rules = await this.rules.forNew('PROJECT');
    const now = new Date();
    const { to, ...made } = await this.database.run(marketOf(member), async (db) => {
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`interested:${member.userId}`}, 0))`;
      const offer = await db.projectOffer.findFirst({ where: { id: offerId, projectId, ...UP } });
      const line = offer && (await this.projects([projectId])).get(projectId)?.line;
      if (!offer || !line) throw refuse('OFFER_CHANGED', HttpStatus.CONFLICT);
      await settleAgreements(db, { projectId }, now);
      if ((await db.agreement.count({ where: { projectId, toId: member.userId, status: { in: OPEN } } })) > 0) throw refuse('AGREEMENT_OPEN', HttpStatus.CONFLICT);
      if ((await db.agreement.count({ where: { toId: member.userId, projectOfferId: { not: null }, createdAt: { gte: today(now) } } })) >= MOST_A_DAY) throw refuse('AGREEMENT_DAY_FULL', HttpStatus.CONFLICT);
      const units = offer.unitIds.length ? await this.freeOf(offer) : null;
      if (units?.length === 0) throw refuse('OFFER_CHANGED', HttpStatus.CONFLICT);
      const { id } = await db.agreement.create({ data: { kind: 'PROJECT', projectId, projectOfferId: offerId, fromId: offer.ownerId, toId: member.userId, turnId: offer.ownerId, answerBy: answerUntil(now, rules.days) }, select: { id: true } });
      const about = projectGlimpse(line, (await freePrices(this.database, [offer])).get(offerId)?.from ?? null, units && units.map((u) => u.name));
      await db.agreementVersion.create({ data: { agreementId: id, no: 1, byId: member.userId, ...offerTerms(offer), property: { ...about } as unknown as Prisma.InputJsonObject } });
      await db.agreementEvent.create({ data: { agreementId: id, no: 1, byId: member.userId, what: 'SENT', at: now, ...said(ticks, rules.line, now) } });
      if (units) await db.agreementUnit.createMany({ data: units.map((u) => ({ agreementId: id, unitId: u.id })) });
      return { id, to: offer.ownerId };
    });
    this.live.tell(to, 'agreements');
    return made;
  }

  /** The units it is about that are still free now. */
  private freeOf({ projectId, unitIds }: ProjectOffer): Promise<{ id: string; name: string }[]> {
    return this.database.run(SYSTEM, async (db) => (await freeUnits(db, projectId)).filter((u) => unitIds.includes(u.id)));
  }

  /** Always the same few questions, however many they are. */
  private async lines(db: Db, member: AuthMember, offers: ProjectOffer[]): Promise<NetworkProject[]> {
    if (offers.length === 0) return [];
    const now = new Date();
    const ids = offers.map((o) => o.projectId);
    const projects = await this.projects(ids);
    const prices = await freePrices(this.database, offers);
    const his = await db.agreement.findMany({ where: { projectId: { in: ids }, toId: member.userId, OR: [{ status: { in: ['PENDING', 'COUNTER'] }, answerBy: { gt: now } }, { status: 'ACTIVE', validUntil: { gt: now } }] }, select: { id: true, projectId: true, status: true } });
    return offers.flatMap((offer) => {
      const [found, price, agreement] = [projects.get(offer.projectId), prices.get(offer.id), his.find((a) => a.projectId === offer.projectId)];
      if (!found) return [];
      return [{ project: { ...found.line, from: price?.from ?? null }, from: found.company, id: offer.id, terms: offerTerms(offer), units: offer.unitIds.length ? (price?.free ?? 0) : null, since: offer.createdAt.toISOString(), agreement: agreement ? { id: agreement.id, active: agreement.status === 'ACTIVE' } : null }];
    });
  }

  /** What everybody may see of these projects. The database has said before that they stand there for this broker. */
  private projects(ids: string[]): Promise<Map<string, { line: ProjectLine; company: string }>> {
    return this.database.run(SYSTEM, async (db) => {
      const rows = await db.project.findMany({ where: { id: { in: ids } }, include: { ...PROJECT_LINE, company: { select: { name: true } } } });
      const units = await unitsOf(db, ids);
      return new Map(rows.map((row) => [row.id, { line: projectLine(this.config.hashSecret, row, units.get(row.id)), company: row.company.name ?? '' }]));
    });
  }

  private log(db: Db, member: AuthMember, projectId: string, details: Record<string, string | number | boolean | null>): Promise<void> {
    return writeAudit(db, { actorUserId: member.userId, actorRole: member.role, action: 'project.open', entityType: 'project', entityId: projectId, details });
  }
}

const UP = { endedAt: null } satisfies Prisma.ProjectOfferWhereInput;
/** One after the other: two taps never open the same project twice. */
const oneOffer = (db: Db, projectId: string) => db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`project-offer:${projectId}`}, 0))`;
/** How many of the units it is about are free, and the lowest price of these. */
async function freePrices(database: DatabaseService, offers: ProjectOffer[]): Promise<Map<string, { free: number; from: number | null }>> {
  const rows = await database.run(SYSTEM, (db) => db.$queryRaw<{ id: string; free: number; from: bigint | null }[]>`
    SELECT o.id, count(*)::int AS free, min(u.price) AS from FROM project_offers o JOIN project_units u ON u.project_id = o.project_id AND (cardinality(o.unit_ids) = 0 OR u.id = ANY(o.unit_ids))
    WHERE o.id = ANY(${offers.map((o) => o.id)}::uuid[]) AND u.status = 'AVAILABLE' AND u.deleted_at IS NULL GROUP BY o.id`);
  return new Map(rows.map((r) => [r.id, { free: r.free, from: r.from === null ? null : Number(r.from) }]));
}
