import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { FeeKind, ProjectKind } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { ProjectOffer } from '../generated/prisma/client.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';
import { today } from '../listings/per-day.service.js';
import { marketOf } from '../listings/properties.service.js';
import { LiveEvents } from '../live/live-events.js';
import { companyOf } from '../projects/project-company.js';
import { PROJECT_LINE, projectLine, type ProjectLine } from '../projects/project-view.js';
import { settleAgreements } from './agreement-close.js';
import type { Glimpse, Terms } from './agreement-view.js';
import { AgreementRulesService } from './agreement-rules.service.js';
import { fits, makeAgreement, MOST_A_DAY, openOnes, projectIsUp, type Ticks, type WithBroker } from './agreements.service.js';
import { BrokersService, demoAllows } from './brokers.service.js';

/** One unit that can be given to a broker. */
interface FreeUnit {
  id: string;
  name: string;
  kind: ProjectKind;
  bhk: number | null;
  price: number | null;
}
/** What the owner of the company sees before he gives the project to somebody. */
export interface ToShare {
  project: ProjectLine;
  units: FreeUnit[];
}
/** What the builder fixed once for every broker of Aangan (V4-2; Phase 6.7). */
interface OpenOffer {
  id: string;
  terms: Terms;
  /** Their names; null = the whole project. */
  units: string[] | null;
  since: string;
}
export interface ProjectBrokers {
  items: (WithBroker & { asks: boolean })[];
  offer: OpenOffer | null;
}
export const offerTerms = (o: ProjectOffer): Terms => ({ feeKind: o.feeKind as FeeKind, fee: Number(o.fee), days: o.days, exclusive: false, words: o.words });
/** So many brokers of one project stand on its page. */
const MOST_BROKERS = 50;
const OPEN = ['PENDING', 'COUNTER', 'ACTIVE'];

/** "Broker ko Project Share" (P2, V4-2; Phase 6.6, of a developer 7.10): a project, whole or some units of it, to one broker, by the same agreement as everything else. Only the owner of the company signs. */
@Injectable()
export class ProjectSharesService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly brokers: BrokersService,
    private readonly live: LiveEvents,
    private readonly rules: AgreementRulesService,
  ) {}

  async toShare(member: AuthMember, projectId: string): Promise<ToShare> {
    mayAdd(member);
    return this.database.run(marketOf(member), async (db) => {
      const row = await ownProject(db, projectId);
      const units = await freeUnits(db, projectId);
      return { project: projectLine(this.config.hashSecret, row, { total: 0, free: units.length, from: lowest(units), types: [] }), units };
    });
  }

  /** The brokers who have it, were asked or ask for it, the newest first; and what stands there for all brokers. */
  async of(member: AuthMember, projectId: string): Promise<ProjectBrokers> {
    mayAdd(member);
    return this.database.run(marketOf(member), async (db) => {
      await ownProject(db, projectId);
      const rows = await db.agreement.findMany({ where: { projectId, fromId: member.userId, kind: 'PROJECT', status: { in: OPEN } }, orderBy: { id: 'desc' }, take: MOST_BROKERS });
      const offer = await db.projectOffer.findFirst({ where: { projectId, endedAt: null } });
      const units = offer?.unitIds.length ? await db.projectUnit.findMany({ where: { id: { in: offer.unitIds }, deletedAt: null }, orderBy: { id: 'asc' }, select: { name: true } }) : null;
      return {
        items: openOnes(rows, new Date()).map((a) => ({ ...a, asks: rows.some((r) => r.id === a.id && r.turnId === member.userId && a.state !== 'ACTIVE') })),
        offer: offer && { id: offer.id, terms: offerTerms(offer), units: units && units.map((u) => u.name), since: offer.createdAt.toISOString() },
      };
    });
  }

  /** Nothing is shared yet: the broker reads name, place, price and which units (V4-4). `unitIds` null = the whole project. */
  async send(member: AuthMember, projectId: string, input: { unitIds: string[] | null; pick: string; terms: Terms; ticks: Ticks }): Promise<{ id: string }> {
    mayAdd(member);
    const rules = await this.rules.forNew('PROJECT');
    const toId = await this.brokers.open(member, input.pick);
    fits('PROJECT', input.terms, 'SELL');
    const now = new Date();
    const made = await this.database.run(marketOf(member), async (db) => {
      // One after the other: two taps never send the same twice.
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`shares:${member.userId}`}, 0))`;
      const row = await ownProject(db, projectId);
      if (row.status !== 'LIVE' || !(await projectIsUp(db, projectId))) throw refuse('PROJECT_GONE', HttpStatus.CONFLICT);
      await settleAgreements(db, { projectId }, now);
      if ((await db.agreement.count({ where: { projectId, toId, status: { in: OPEN } } })) > 0) throw refuse('AGREEMENT_OPEN', HttpStatus.CONFLICT);
      await demoAllows(db, member, toId);
      if ((await db.agreement.count({ where: { fromId: member.userId, createdAt: { gte: today(now) } } })) >= MOST_A_DAY) throw refuse('AGREEMENT_DAY_FULL', HttpStatus.CONFLICT);
      const free = await freeUnits(db, projectId);
      const chosen = chosenOf(free, input.unitIds);
      const { id } = await makeAgreement(db, member, { kind: 'PROJECT', projectId, about: projectGlimpse(projectLine(this.config.hashSecret, row), lowest(chosen ?? free), chosen && chosen.map((u) => u.name)), toId, terms: input.terms, ticks: input.ticks }, rules, now);
      if (chosen) await db.agreementUnit.createMany({ data: chosen.map((u) => ({ agreementId: id, unitId: u.id })) });
      return { id };
    });
    this.live.tell(toId, 'agreements');
    return made;
  }
}

/** Of the own company; anybody else's reads as "not there". */
export async function ownProject(db: Db, id: string) {
  const company = await companyOf(db);
  const row = company?.role === 'OWNER' ? await db.project.findFirst({ where: { id, companyId: company.id, deletedAt: null }, include: PROJECT_LINE }) : null;
  if (!row) throw refuse('PROJECT_GONE', HttpStatus.NOT_FOUND);
  return row;
}
/** At most UNITS.project of them: that is how many a project can have. */
export async function freeUnits(db: Db, projectId: string): Promise<FreeUnit[]> {
  const rows = await db.projectUnit.findMany({ where: { projectId, status: 'AVAILABLE', deletedAt: null }, orderBy: [{ kind: 'asc' }, { bhk: 'asc' }, { id: 'asc' }], select: { id: true, name: true, kind: true, bhk: true, price: true } });
  return rows.map((u) => ({ ...u, kind: u.kind as ProjectKind, price: u.price === null ? null : Number(u.price) }));
}
export const lowest = (units: Pick<FreeUnit, 'price'>[]): number | null => units.reduce<number | null>((least, { price }) => (price !== null && (least === null || price < least) ? price : least), null);
/** null = the whole project; one that is not free any more stops it. */
export function chosenOf(free: FreeUnit[], unitIds: string[] | null): FreeUnit[] | null {
  const chosen = unitIds && free.filter((u) => unitIds.includes(u.id));
  if (chosen && (chosen.length === 0 || chosen.length !== new Set(unitIds).size)) throw refuse('UNIT_CHANGED', HttpStatus.CONFLICT);
  return chosen;
}
/** What stands on the paper about a project (V4-4). */
export const projectGlimpse = (line: ProjectLine, price: number | null, units: string[] | null): Glimpse => ({ purpose: 'SELL', form: null, type: null, city: line.city, area: line.area, bhk: null, size: null, unit: null, price, project: { name: line.name ?? '', kinds: line.kinds, units, ...(line.type && { developer: true as const }) } });
