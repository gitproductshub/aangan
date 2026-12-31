import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { type EnquirySide, type EnquiryState, type RatingPoint, ratingPoints, type ReviewState } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { CaptchaService } from '../captcha/captcha.service.js';
import { decryptText, encryptText } from '../common/crypto.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { fileLink } from '../files/file-links.js';
import type { Prisma } from '../generated/prisma/client.js';
import { askedBefore } from '../listings/asked-before.js';
import { type EnquiryNumbers, toMe, waitingOf } from './waiting.js';
import { pageWhere } from '../listings/listing-life.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';
import type { Names } from '../listings/listing-view.js';
import { openLine, type OpenLine, openLineOf } from '../listings/open-view.js';
import { PerDayService, today } from '../listings/per-day.service.js';
import { marketOf, openTo } from '../listings/properties.service.js';
import { LiveEvents } from '../live/live-events.js';
import { keysOf, tellWatchers } from '../projects/leads.service.js';

interface Visit {
  at: string;
  /** ASKED = waits for an answer; OFF = one of them said no. */
  state: 'ASKED' | 'AGREED' | 'OFF';
  /** This member proposed the time. */
  mine: boolean;
}
interface EnquiryProject {
  id: string;
  name: string | null;
  city: Names | null;
  area: Names | null;
  cover: string | null;
}
/** The shop of a vendor (Phase 8.3), as everybody sees it. */
interface EnquiryShop {
  id: string;
  name: string;
  city: string | null;
  photo: string | null;
  categories: Names[];
}
export interface EnquiryLine {
  id: string;
  side: EnquirySide;
  at: string;
  /** The other person; null = the account is not open any more. */
  name: string | null;
  /** null = the property is not there any more, or is changed just now. */
  property: OpenLine | null;
  /** Asked about a project of a builder (Phase 6.5); null = a property, or it is not up any more. */
  project: EnquiryProject | null;
  /** It went to the shop of a vendor: `shop` is null when that one is not open any more. */
  toShop: boolean;
  shop: EnquiryShop | null;
  /** What the customer wrote to the shop. */
  words: string | null;
  visit: Visit | null;
  /** How far the owner is; only for him. */
  status: EnquiryState | null;
  /** The owner did not open it yet. */
  fresh: boolean;
  /** Over the number of his plan: who asked opens with a higher plan or next month (Phase 11.1). Only for the owner. */
  waits: boolean;
  /** The other one is the broker of the owner (Phase 3.9). */
  broker: boolean;
}
export interface EnquiryFull extends EnquiryLine {
  /** Who of the company the number belongs to; only when it was about a project. */
  contact: string | null;
  phone: string | null;
  /** The owner's own note; the other one never learns of it. */
  note: string | null;
  /** The owner's words to everybody who asks. */
  autoReply: string | null;
  /** What this member said about the owner; only for the one who asked. */
  rating: { stars: number; points: RatingPoint[]; /** His own words about a shop, and what Aangan said to them. */ words: string | null; state: ReviewState | null; reason: string | null } | null;
}
/** What it is about beside a property. */
type Business = { projectId: string } | { shopId: string };
interface Filter {
  side: EnquirySide;
  status?: EnquiryState;
  listingId?: string;
}

const ROW = { id: true, listingId: true, projectId: true, shopId: true, wordsEncrypted: true, fromId: true, toId: true, status: true, openedAt: true, visitAt: true, visitState: true, visitBy: true, createdAt: true } as const satisfies Prisma.EnquirySelect;
type Row = Prisma.EnquiryGetPayload<{ select: typeof ROW }>;
interface Person {
  id: string;
  name: string | null;
  waits: boolean;
  phone_encrypted: string | null;
  away: boolean;
  auto_reply: string | null;
  broker: boolean;
  contact: string | null;
}
interface ProjectRow extends Omit<EnquiryProject, 'cover'> {
  enquiry: string;
  area_text: string | null;
  cover: string | null;
}
interface ShopRow extends EnquiryShop {
  enquiry: string;
}

/** Call, WhatsApp, enquiry and visit (V3-4, V3-5, P5; Phase 3.7): the numbers open only between the two people of an enquiry. */
@Injectable()
export class EnquiriesService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly captcha: CaptchaService,
    private readonly perDay: PerDayService,
    private readonly live: LiveEvents,
  ) {}

  async ask(member: AuthMember, listingId: string, token: string | undefined): Promise<EnquiryFull> {
    mayAdd(member);
    // Asked before: the same enquiry opens again, without a check and without counting. The owner instead of his broker (or the other way) is asked anew.
    const before = await this.database.run(marketOf(member), (db) => askedBefore(db, member.userId, listingId));
    if (before) return this.one(member, before.id);
    await this.captcha.human(token);
    const most = await this.perDay.most('enquiries');
    const now = new Date();
    const { id, toId } = await this.database.run(marketOf(member), async (db) => {
      // One at a time per member: two taps never make two, and never pass the number of the day.
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`enquiries:${member.userId}`}, 0))`;
      const listing = await db.listing.findFirst({ where: { id: listingId, ...openTo(member, now) }, select: { ownerId: true, status: true } });
      if (!listing) throw refuse('LISTING_GONE', HttpStatus.NOT_FOUND);
      if (listing.ownerId === member.userId) throw refuse('ENQUIRY_OWN', HttpStatus.CONFLICT);
      if (listing.status !== 'LIVE') throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
      const same = await askedBefore(db, member.userId, listingId);
      if (same) return same;
      if ((await db.enquiry.count({ where: { fromId: member.userId, createdAt: { gte: today(now) } } })) >= most) throw refuse('ENQUIRY_DAY_FULL', HttpStatus.CONFLICT);
      return db.enquiry.create({ data: { listingId, fromId: member.userId, toId: listing.ownerId }, select: { id: true, toId: true } });
    });
    this.live.tell(toId, 'enquiries');
    return this.one(member, id);
  }

  /** The same for a project (P2 "Customer inquiry"; Phase 6.5): it goes to the company, which gives it to somebody of its team. */
  async askProject(member: AuthMember, projectId: string, token: string | undefined): Promise<EnquiryFull> {
    const id = await this.askOnce(member, { projectId }, token, async (db) => {
      const me = await db.user.findUniqueOrThrow({ where: { id: member.userId }, select: { fullName: true, phoneEncrypted: true } });
      const made = await this.toBusiness(db, member.userId, { projectId });
      // The company finds him by name and number; nobody reads them out of these keys.
      const { keys, customer } = keysOf(this.config.hashSecret, projectId, me.fullName ?? '', me.phoneEncrypted ? decryptText(this.config.hashSecret, 'phone', me.phoneEncrypted)?.replace(/^\+91/, '') ?? null : null);
      await db.$executeRaw`SELECT lead_keys(${made}::uuid, ${keys}::text[], ${customer})`;
      return made;
    });
    await tellWatchers(this.database, this.live, id);
    return this.one(member, id);
  }

  /** The same for the shop of a vendor (P6 "Customer inquiry"; Phase 8.3), with what he needs in his own words; also a broker, builder or developer (Phase 8.9). */
  async askShop(member: AuthMember, shopId: string, words: string | null, token: string | undefined): Promise<EnquiryFull> {
    const wordsEncrypted = words && encryptText(this.config.hashSecret, 'enquiry-words', words);
    let toId: string | null = null;
    const id = await this.askOnce(member, { shopId }, token, async (db) => {
      const made = await this.toBusiness(db, member.userId, { shopId, wordsEncrypted });
      ({ toId } = await db.enquiry.findUniqueOrThrow({ where: { id: made }, select: { toId: true } }));
      return made;
    });
    if (toId) this.live.tell(toId, 'enquiries');
    return this.one(member, id);
  }

  /**
   * The Home Setup Package (P6; Phase 8.6): the same words to several shops, one check for all. A shop he asked before keeps its enquiry and is
   * not counted again. All of them or none: when one closed meanwhile, he chooses again.
   */
  async askShops(member: AuthMember, shopIds: string[], words: string | null, token: string | undefined): Promise<EnquiryFull[]> {
    mayAdd(member);
    const asked = (db: Db) => db.enquiry.findMany({ where: { fromId: member.userId, shopId: { in: shopIds } }, select: { id: true, shopId: true } });
    const before = await this.database.run(marketOf(member), asked);
    if (before.length < shopIds.length) await this.captcha.human(token);
    const most = await this.perDay.most('enquiries');
    const { ids, told } = await this.database.run(marketOf(member), async (db) => {
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`enquiries:${member.userId}`}, 0))`;
      const old = await asked(db);
      const fresh = shopIds.filter((id) => !old.some((e) => e.shopId === id));
      if (fresh.length > 0 && (await db.enquiry.count({ where: { fromId: member.userId, createdAt: { gte: today(new Date()) } } })) + fresh.length > most) throw refuse('ENQUIRY_DAY_FULL', HttpStatus.CONFLICT);
      const made = new Map(old.map((e) => [e.shopId, e.id]));
      // Always in the same order: two members who ask the same shops at once wait for each other, never for ever.
      for (const shopId of [...fresh].sort()) made.set(shopId, await this.toBusiness(db, member.userId, { shopId, wordsEncrypted: words && encryptText(this.config.hashSecret, 'enquiry-words', words) }));
      const told = await db.enquiry.findMany({ where: { fromId: member.userId, shopId: { in: fresh } }, select: { toId: true } });
      return { ids: shopIds.flatMap((id) => made.get(id) ?? []), told };
    });
    for (const { toId } of told) this.live.tell(toId, 'enquiries');
    const all: EnquiryFull[] = [];
    for (const id of ids) all.push(await this.one(member, id));
    return all;
  }

  /** Asked before: the same enquiry opens again, without a check and without counting. Else a person, and within the number of the day. */
  private async askOnce(member: AuthMember, about: Business, token: string | undefined, make: (db: Db) => Promise<string>): Promise<string> {
    mayAdd(member);
    const before = await this.before(member, about);
    if (before.id) return before.id;
    await this.captcha.human(token);
    const most = await this.perDay.most('enquiries');
    return this.database.run(marketOf(member), async (db) => {
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`enquiries:${member.userId}`}, 0))`;
      const same = await db.enquiry.findFirst({ where: { ...about, fromId: member.userId }, select: { id: true } });
      if (same) return same.id;
      if ((await db.enquiry.count({ where: { fromId: member.userId, createdAt: { gte: today(new Date()) } } })) >= most) throw refuse('ENQUIRY_DAY_FULL', HttpStatus.CONFLICT);
      return make(db);
    });
  }

  /** The database says to whom it goes, and whether this project or shop takes one (enquiries_people). */
  private async toBusiness(db: Db, fromId: string, about: Business & { wordsEncrypted?: string | null }): Promise<string> {
    try {
      return (await db.enquiry.create({ data: { ...about, fromId, toId: fromId }, select: { id: true } })).id;
    } catch (error) {
      if (String(error).includes('takes no enquiry')) throw refuse('LISTING_GONE', HttpStatus.NOT_FOUND);
      throw error;
    }
  }

  /** His enquiry about this project or to this shop, when there is one. */
  async before(member: AuthMember, about: Business): Promise<{ id: string | null }> {
    const row = await this.database.run(marketOf(member), (db) => db.enquiry.findFirst({ where: { ...about, fromId: member.userId }, select: { id: true } }));
    return { id: row?.id ?? null };
  }

  async list(member: AuthMember, { side, status, listingId }: Filter, page: ListQuery): Promise<ListPage<EnquiryLine>> {
    mayAdd(member);
    const where: Prisma.EnquiryWhereInput = { ...(side === 'in' ? { ...toMe(member), status } : { fromId: member.userId }), listingId };
    return this.database.run(marketOf(member), async (db) => {
      const found = await readListPage(member.role, page, 'desc', ({ where: from, ...rest }) => db.enquiry.findMany({ where: { AND: [where, from] }, ...rest, select: ROW }), () => db.enquiry.count({ where }));
      return { ...found, items: (await this.lines(db, member, found.items)).map(({ line }) => line) };
    });
  }

  /** `papers`: so often he asked to see the papers of a project (Phase 7.6); `shops`: so many shops he asked (Phase 8.9). */
  async numbers(member: AuthMember): Promise<EnquiryNumbers & { papers: number; partners: number; shops: number }> {
    mayAdd(member);
    return this.database.run(marketOf(member), async (db) => ({ ...(await waitingOf(db, member)), papers: await db.lockerDoor.count({ where: { userId: member.userId } }), partners: await db.partnerAsk.count({ where: { fromId: member.userId } }), shops: await db.enquiry.count({ where: { fromId: member.userId, shopId: { not: null } } }) }));
  }

  /** Visits that are agreed, from this moment on; for the day of a broker (Phase 5.3). */
  async agreed(db: Db, member: AuthMember, from: Date, until: Date, most: number): Promise<EnquiryLine[]> {
    const rows = await db.enquiry.findMany({ where: { toId: member.userId, visitState: 'AGREED', visitAt: { gt: from, lte: until } }, orderBy: [{ visitAt: 'asc' }, { id: 'asc' }], take: most, select: ROW });
    return (await this.lines(db, member, rows)).map(({ line }) => line);
  }

  /** Who asked last about his properties; for the dashboard of a broker (Phase 5.9). */
  async latest(db: Db, member: AuthMember, most: number): Promise<EnquiryLine[]> {
    const rows = await db.enquiry.findMany({ where: { toId: member.userId }, orderBy: { id: 'desc' }, take: most, select: ROW });
    return (await this.lines(db, member, rows)).map(({ line }) => line);
  }

  /** For Home: what waits, the next visits of both sides, and who asked last. */
  async forHome(db: Db, member: AuthMember, most: number, now: Date): Promise<{ waiting: EnquiryNumbers; asked: number; visits: EnquiryLine[]; latest: EnquiryLine[] }> {
    const visits = await db.enquiry.findMany({
      where: { OR: [{ fromId: member.userId }, { toId: member.userId }], visitAt: { gt: now }, visitState: { in: ['ASKED', 'AGREED'] } },
      orderBy: [{ visitAt: 'asc' }, { id: 'asc' }],
      take: most,
      select: ROW,
    });
    const latest = await db.enquiry.findMany({ where: { toId: member.userId, status: { not: 'CLOSED' } }, orderBy: { id: 'desc' }, take: most, select: ROW });
    const lines = (await this.lines(db, member, [...visits, ...latest.filter((l) => !visits.some((v) => v.id === l.id))])).map(({ line }) => line);
    const of = (rows: Row[]) => rows.flatMap((r) => lines.filter((l) => l.id === r.id));
    return { waiting: await waitingOf(db, member), asked: await db.enquiry.count({ where: { fromId: member.userId } }), visits: of(visits), latest: of(latest) };
  }

  async one(member: AuthMember, id: string): Promise<EnquiryFull> {
    mayAdd(member);
    return this.database.run(marketOf(member), async (db) => {
      const row = await db.enquiry.findFirst({ where: { id, OR: [{ fromId: member.userId }, toMe(member)] }, select: { ...ROW, noteEncrypted: true } });
      const [found] = row ? await this.lines(db, member, [row]) : [];
      if (!row || !found) throw refuse('ENQUIRY_GONE', HttpStatus.NOT_FOUND);
      const { line, person } = found;
      const rating = line.side === 'out' ? await db.rating.findUnique({ where: { fromId_toId: { fromId: member.userId, toId: row.toId } }, select: { stars: true, points: true, words: true, wordsState: true, wordsReason: true } }) : null;
      return {
        ...line,
        contact: person?.contact ?? null,
        phone: person?.phone_encrypted ? decryptText(this.config.hashSecret, 'phone', person.phone_encrypted) : null,
        note: line.side === 'in' && row.noteEncrypted ? decryptText(this.config.hashSecret, 'enquiry-note', row.noteEncrypted) : null,
        autoReply: person?.auto_reply ?? null,
        rating: rating && { stars: rating.stars, points: rating.points as RatingPoint[], words: rating.words, state: rating.wordsState as ReviewState | null, reason: rating.wordsReason },
      };
    });
  }

  /** The owner looked at it: it is not counted as new any more. */
  async opened(member: AuthMember, id: string): Promise<void> {
    await this.asOwner(member, id, { openedAt: new Date() }, { openedAt: null }, true);
  }

  async setStatus(member: AuthMember, id: string, status: EnquiryState): Promise<void> {
    await this.asOwner(member, id, { status });
  }

  async setNote(member: AuthMember, id: string, text: string): Promise<void> {
    await this.asOwner(member, id, { noteEncrypted: text ? encryptText(this.config.hashSecret, 'enquiry-note', text) : null });
  }

  /** Either of them proposes a time; the other one answers. A new time takes the place of the old one. */
  async propose(member: AuthMember, id: string, at: Date): Promise<void> {
    await this.visit(member, id, async (db, row, mine) => {
      const open = row.listingId ? (await db.listing.findFirst({ where: { id: row.listingId, ...pageWhere(new Date()) }, select: { status: true } }))?.status === 'LIVE' : (await projectsOf(db, [id])).length > 0;
      if (!open) throw refuse('LISTING_CHANGED', HttpStatus.CONFLICT);
      // A closed enquiry is open again when the other person wants to come and see it.
      const back = mine === 'FROM' && row.status === 'CLOSED' ? { status: 'NEW', openedAt: null } : {};
      return db.enquiry.updateMany({ where: { id }, data: { visitAt: at, visitState: 'ASKED', visitBy: mine, ...back } });
    });
  }

  /** Yes = agreed (only the one who was asked); no = off, by both of them, also after it was agreed. */
  async answer(member: AuthMember, id: string, at: Date, yes: boolean): Promise<void> {
    await this.visit(member, id, (db, _row, mine) =>
      db.enquiry.updateMany({
        where: { id, visitAt: at, ...(yes ? { visitState: 'ASKED', visitBy: mine === 'FROM' ? 'TO' : 'FROM', AND: { visitAt: { gt: new Date() } } } : { visitState: { in: ['ASKED', 'AGREED'] } }) },
        data: { visitState: yes ? 'AGREED' : 'OFF' },
      }),
    );
  }

  /** Stars for the owner, or for the shop of a vendor (P6; Phase 8.4), by somebody who asked him (Common p3; Phase 3.8). Said again = the new one counts. */
  async rate(member: AuthMember, id: string, stars: number, points: RatingPoint[], words: string | null): Promise<void> {
    mayAdd(member);
    await this.database.run(marketOf(member), async (db) => {
      // A company is not rated: whoever of its team answered would get the stars of its owner.
      const row = await db.enquiry.findFirst({ where: { id, fromId: member.userId, projectId: null }, select: { toId: true, shopId: true } });
      if (!row) throw refuse('ENQUIRY_GONE', HttpStatus.NOT_FOUND);
      // New words wait for Aangan; the database sees to that.
      const said = { stars, points: ratingPoints(stars, row.shopId !== null).filter((p) => points.includes(p)), ...(row.shopId !== null && { words }) };
      const people = { fromId: member.userId, toId: row.toId };
      await db.rating.upsert({ where: { fromId_toId: people }, create: { ...people, ...said }, update: said });
    });
  }

  async autoReply(member: AuthMember): Promise<{ text: string | null }> {
    const { autoReply } = await this.database.run(marketOf(member), (db) => db.user.findUniqueOrThrow({ where: { id: member.userId }, select: { autoReply: true } }));
    return { text: autoReply };
  }

  async setAutoReply(member: AuthMember, text: string): Promise<void> {
    mayAdd(member);
    await this.database.run(marketOf(member), (db) => db.user.update({ where: { id: member.userId }, data: { autoReply: text || null } }));
  }

  private async asOwner(member: AuthMember, id: string, data: Prisma.EnquiryUpdateManyMutationInput, only: Prisma.EnquiryWhereInput = {}, quiet = false): Promise<void> {
    mayAdd(member);
    const { count } = await this.database.run(marketOf(member), (db) => db.enquiry.updateMany({ where: { id, ...toMe(member), ...only }, data }));
    if (count === 0 && !quiet) throw refuse('ENQUIRY_GONE', HttpStatus.NOT_FOUND);
  }

  private async visit(member: AuthMember, id: string, change: (db: Db, row: { listingId: string | null; status: string }, mine: 'FROM' | 'TO') => Promise<{ count: number }>): Promise<void> {
    mayAdd(member);
    const { other, project } = await this.database.run(marketOf(member), async (db) => {
      const row = await db.enquiry.findFirst({ where: { id, shopId: null, OR: [{ fromId: member.userId }, toMe(member)] }, select: { fromId: true, toId: true, listingId: true, projectId: true, status: true } });
      if (!row) throw refuse('ENQUIRY_GONE', HttpStatus.NOT_FOUND);
      const mine = row.fromId === member.userId ? 'FROM' : 'TO';
      if ((await change(db, row, mine)).count === 0) throw refuse('VISIT_CHANGED', HttpStatus.CONFLICT);
      return { other: mine === 'FROM' ? row.toId : row.fromId, project: row.projectId !== null };
    });
    if (project) await tellWatchers(this.database, this.live, id);
    else this.live.tell(other, 'enquiries');
  }

  /** The other people and the properties of these rows, two questions for all of them. */
  private async lines(db: Db, member: AuthMember, rows: Row[]): Promise<{ line: EnquiryLine; person: Person | undefined }[]> {
    if (rows.length === 0) return [];
    const people = await db.$queryRaw<Person[]>`SELECT * FROM enquiry_people(${rows.map((r) => r.id)}::uuid[])`;
    // A shop or a company has none about a property: then nothing is asked (it was half the time of its Home).
    const about = rows.flatMap((r) => r.listingId ?? []);
    const listings = about.length ? await db.listing.findMany({ where: { id: { in: about }, deletedAt: null }, ...openLineOf(member.userId) }) : [];
    const asked = rows.filter((r) => r.projectId !== null);
    const projects = asked.length ? await projectsOf(db, asked.map((r) => r.id)) : [];
    const toShops = rows.filter((r) => r.shopId !== null);
    const shops = toShops.length ? await db.$queryRaw<ShopRow[]>`SELECT * FROM enquiry_shops(${toShops.map((r) => r.id)}::uuid[])` : [];
    return rows.map((r) => {
      const side = r.toId === member.userId ? 'in' : 'out';
      const person = people.find((p) => p.id === r.id);
      const listing = listings.find((l) => l.id === r.listingId);
      const line: EnquiryLine = {
        id: r.id,
        side,
        at: r.createdAt.toISOString(),
        name: person && !person.away ? person.name : null,
        property: listing ? openLine(this.config.hashSecret, member.userId, listing) : null,
        project: projectLine(this.config.hashSecret, projects.find((p) => p.enquiry === r.id)),
        toShop: r.shopId !== null,
        shop: shopLine(this.config.hashSecret, shops.find((s) => s.enquiry === r.id)),
        words: r.wordsEncrypted && !person?.waits ? decryptText(this.config.hashSecret, 'enquiry-words', r.wordsEncrypted) : null,
        visit: r.visitAt ? { at: r.visitAt.toISOString(), state: r.visitState as Visit['state'], mine: r.visitBy === (side === 'in' ? 'TO' : 'FROM') } : null,
        status: side === 'in' ? (r.status as EnquiryState) : null,
        fresh: side === 'in' && r.status === 'NEW' && r.openedAt === null,
        waits: person?.waits === true,
        broker: side === 'out' && person?.broker === true,
      };
      return { line, person };
    });
  }
}

/** The cards of the projects that are up, only for the two sides of these enquiries. */
const projectsOf = (db: Db, ids: string[]) => db.$queryRaw<ProjectRow[]>`SELECT * FROM enquiry_projects(${ids}::uuid[])`;
const projectLine = (secret: string, row: ProjectRow | undefined): EnquiryProject | null =>
  row ? { id: row.id, name: row.name, city: row.city, area: row.area ?? (row.area_text ? { en: row.area_text, hi: null, gu: null } : null), cover: row.cover && fileLink(secret, row.cover, 'small') } : null;
const shopLine = (secret: string, row: ShopRow | undefined): EnquiryShop | null => (row ? { id: row.id, name: row.name, city: row.city, photo: row.photo && fileLink(secret, row.photo, 'small'), categories: row.categories } : null);
