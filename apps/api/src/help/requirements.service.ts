import { BadRequestException, HttpStatus, Injectable } from '@nestjs/common';
import { type Furnishing, type ListingPurpose, MOST_NEEDS, type Possession, type PropertyForm, purposeFits, searchMore, type Tenant, tradesIn, type Zone } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';
import { type Names, names } from '../listings/listing-view.js';
import { marketOf } from '../listings/properties.service.js';
import { type PropertyFilter, PropertySearch } from '../search/property-search.js';

/** What a member looks for: the same answers as the search, and a few own words. */
export interface NeedInput {
  purpose: ListingPurpose;
  typeId: string;
  cityId: string;
  areaId: string | null;
  min: number | null;
  /** Rupees; on rent: a month. */
  max: number;
  bhk: number | null;
  furnishing: Furnishing | null;
  tenant: Tenant | null;
  possession: Possession | null;
  zone: Zone | null;
  road: boolean;
  note: string | null;
}
export interface Need extends NeedInput {
  id: string;
  type: Names;
  form: PropertyForm;
  city: Names;
  area: Names | null;
  open: boolean;
  at: string;
  /** Properties that fit and are up now; null = it is closed. */
  found: number | null;
}

const ENTRIES = { type: true, city: true, area: true } as const satisfies Prisma.RequirementInclude;
type Row = Prisma.RequirementGetPayload<{ include: typeof ENTRIES }>;

/** "My requirements" (P5 Kharidna, Common p3; Phase 3.8). Brokers read them in their own Part. */
@Injectable()
export class RequirementsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly search: PropertySearch,
  ) {}

  async list(member: AuthMember, open: boolean, page: ListQuery): Promise<ListPage<Need>> {
    mayAdd(member);
    const where = { userId: member.userId, closedAt: open ? null : { not: null } };
    return this.database.run(marketOf(member), async (db) => {
      const found = await readListPage(member.role, page, 'desc', ({ where: from, ...rest }) => db.requirement.findMany({ where: { AND: [where, from] }, ...rest, include: ENTRIES }), () => db.requirement.count({ where }));
      return { ...found, items: await this.view(db, found.items) };
    });
  }

  /** For Home: how many are open, and how many properties fit at least one of them. */
  async forHome(db: Db, member: AuthMember, now: Date): Promise<{ open: number; fits: number }> {
    const rows = await db.requirement.findMany({ where: { userId: member.userId, closedAt: null }, include: ENTRIES });
    return { open: rows.length, fits: await this.search.countAny(db, rows.map(filterOf), now) };
  }

  async one(member: AuthMember, id: string): Promise<Need> {
    mayAdd(member);
    return this.database.run(marketOf(member), async (db) => {
      const row = await db.requirement.findFirst({ where: { id, userId: member.userId }, include: ENTRIES });
      const [need] = row ? await this.view(db, [row]) : [];
      if (!need) throw refuse('NEED_GONE', HttpStatus.NOT_FOUND);
      return need;
    });
  }

  async add(member: AuthMember, input: NeedInput): Promise<{ id: string }> {
    mayAdd(member);
    return this.database.run(actorOf(member), async (db) => {
      const data = await this.checked(db, member, input);
      await this.room(db, member);
      return db.requirement.create({ data: { userId: member.userId, ...data }, select: { id: true } });
    });
  }

  async change(member: AuthMember, id: string, input: NeedInput): Promise<void> {
    mayAdd(member);
    await this.database.run(actorOf(member), async (db) => {
      const data = await this.checked(db, member, input);
      const { count } = await db.requirement.updateMany({ where: { id, userId: member.userId, closedAt: null }, data });
      if (count === 0) throw refuse('NEED_GONE', HttpStatus.NOT_FOUND);
    });
  }

  /** Found or not looked for any more; open again takes one of the places. */
  async setOpen(member: AuthMember, id: string, open: boolean): Promise<void> {
    mayAdd(member);
    await this.database.run(actorOf(member), async (db) => {
      const row = await db.requirement.findFirst({ where: { id, userId: member.userId }, select: { closedAt: true } });
      if (!row) throw refuse('NEED_GONE', HttpStatus.NOT_FOUND);
      if ((row.closedAt === null) === open) return;
      if (open) await this.room(db, member);
      await db.requirement.updateMany({ where: { id, userId: member.userId }, data: { closedAt: open ? null : new Date() } });
    });
  }

  /** One at a time per member, so two taps never pass the limit. */
  private async room(db: Db, member: AuthMember): Promise<void> {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`requirements:${member.userId}`}, 0))`;
    if ((await db.requirement.count({ where: { userId: member.userId, closedAt: null } })) >= MOST_NEEDS) throw refuse('NEEDS_FULL', HttpStatus.CONFLICT);
  }

  /** Kind and place are in the lists, and only what is asked about this kind is kept (a plot has no bedrooms). */
  private async checked(db: Db, member: AuthMember, { purpose, typeId, cityId, areaId, min, max, note, ...more }: NeedInput) {
    const entries = await db.listEntry.findMany({ where: { id: { in: [typeId, cityId, ...(areaId ? [areaId] : [])] }, hiddenAt: null }, select: { id: true, kind: true, parentId: true, form: true } });
    const type = entries.find((e) => e.id === typeId && e.kind === 'PROPERTY');
    const place = entries.some((e) => e.id === cityId && e.kind === 'CITY') && (!areaId || entries.some((e) => e.id === areaId && e.kind === 'AREA' && e.parentId === cityId));
    if (!type || !place) throw refuse('LIST_ENTRY_GONE', HttpStatus.CONFLICT);
    const form = (type.form ?? 'OTHER') as PropertyForm;
    if (!purposeFits(purpose, form)) throw refuse('LISTING_NOT_ON_RENT', HttpStatus.CONFLICT);
    if (!tradesIn(member.role, purpose, form)) throw new BadRequestException();
    const asked = searchMore({ form, purpose });
    return {
      purpose,
      typeId,
      cityId,
      areaId,
      min,
      max,
      note: note || null,
      bhk: asked.includes('bhk') ? more.bhk : null,
      furnishing: asked.includes('furnishing') ? more.furnishing : null,
      tenant: asked.includes('tenants') ? more.tenant : null,
      possession: asked.includes('possession') ? more.possession : null,
      zone: asked.includes('zone') ? more.zone : null,
      road: asked.includes('road') && more.road,
    };
  }

  /** One question for the numbers of all of them. */
  private async view(db: Db, rows: Row[]): Promise<Need[]> {
    const found = await this.search.count(db, rows.filter((r) => !r.closedAt).map((r) => ({ id: r.id, filter: filterOf(r) })), new Date());
    return rows.map((r) => ({
      id: r.id,
      purpose: r.purpose as ListingPurpose,
      typeId: r.typeId,
      type: names(r.type),
      form: (r.type.form ?? 'OTHER') as PropertyForm,
      cityId: r.cityId,
      city: names(r.city),
      areaId: r.areaId,
      area: r.area && names(r.area),
      min: r.min === null ? null : Number(r.min),
      max: Number(r.max),
      bhk: r.bhk,
      furnishing: r.furnishing as Furnishing | null,
      tenant: r.tenant as Tenant | null,
      possession: r.possession as Possession | null,
      zone: r.zone as Zone | null,
      road: r.road,
      note: r.note,
      open: r.closedAt === null,
      at: r.createdAt.toISOString(),
      found: found.get(r.id) ?? null,
    }));
  }
}

const filterOf = (r: Row): PropertyFilter => ({
  purpose: r.purpose as ListingPurpose,
  typeId: r.typeId,
  cityId: r.cityId,
  areaId: r.areaId ?? undefined,
  min: r.min === null ? undefined : Number(r.min),
  max: Number(r.max),
  bhk: r.bhk ?? undefined,
  furnishing: (r.furnishing ?? undefined) as Furnishing | undefined,
  tenant: (r.tenant ?? undefined) as Tenant | undefined,
  possession: (r.possession ?? undefined) as Possession | undefined,
  zone: (r.zone ?? undefined) as Zone | undefined,
  road: r.road,
});
