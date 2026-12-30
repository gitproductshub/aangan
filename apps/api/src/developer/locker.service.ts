import type { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { FILE_RULES, LOCKER, LOCKER_PAPERS, type LockerPaper } from '@aangan/validation';
import { alertSuperAdmin } from '../monitoring/alerts.js';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { storeSealed } from '../broker/diary/diary-store.js';
import { decryptFile, decryptText, keyedHash, sameHash, timeId } from '../common/crypto.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { diaryKey, type FileSize } from '../files/file-links.js';
import { pdfIsSafe } from '../files/pdf.js';
import { readyPhoto } from '../files/photo.js';
import { actorOf, type MemberRole, withTests } from '../admin/members.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { whole } from '../listings/file-keeper.service.js';
import { GoneFilesService, undoSince } from '../listings/gone-files.service.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';
import { LiveEvents } from '../live/live-events.js';
import { lockerPapers } from '../projects/project-papers.js';
import { FILE_STORAGE, type FileStorage } from '../storage/storage.types.js';

export const LOCKER_FILE_KINDS = ['PHOTO', 'PDF'] as const;
export type LockerFileKind = (typeof LOCKER_FILE_KINDS)[number];
/** ASKED = the developer has to say yes, AGREED = Aangan verifies, OPEN until `endsAt`, OVER = that time has passed, REFUSED, CLOSED = taken back. */
type DoorState = 'ASKED' | 'AGREED' | 'OPEN' | 'OVER' | 'REFUSED' | 'CLOSED';
export const DOOR_SHOWS = ['WAITING', 'OPEN', 'ALL'] as const;
export type DoorShow = (typeof DOOR_SHOWS)[number];

export interface LockerFileLine {
  id: string;
  paper: LockerPaper;
  kind: LockerFileKind;
  bytes: number;
  at: string;
}
interface Door {
  id: string;
  state: DoorState;
  at: string;
  endsAt: string | null;
  closedBy: 'DEVELOPER' | 'AANGAN' | 'SELF' | null;
}
/** For who asked: where it stands, and the papers once it is open. */
export interface MyDoor extends Door {
  project: { id: string; name: string | null };
  files: LockerFileLine[];
}
/** For the developer and Super Admin: who asks. `looks` = how often they opened a paper. */
export interface DoorLine extends Door {
  /** null = the account is not open any more. */
  name: string | null;
  phone: string | null;
  role: MemberRole;
  city: string | null;
  looks: number;
  lastLook: string | null;
}
/** The page where one asks: which papers there are, and the own request. */
export interface LockerPageView {
  name: string | null;
  company: string | null;
  papers: LockerPaper[];
  /** The own project. */
  own: boolean;
  door: MyDoor | null;
}
export interface AdminDoorLine extends DoorLine {
  userId: string;
  project: { id: string; name: string | null };
  company: string | null;
  agreedAt: string | null;
}
/** A project that has papers, for staff. */
export interface Shelf {
  id: string;
  name: string | null;
  company: string | null;
  city: string | null;
  status: string;
  papers: LockerPaper[];
}
export interface DoorFilter {
  show?: DoorShow;
  test?: '1';
  only?: string;
  late?: '1';
}
export interface LookLine {
  id: string;
  /** null = Aangan. */
  name: string | null;
  paper: LockerPaper;
  at: string;
}

const ACTIVE = ['ASKED', 'AGREED', 'OPEN'];
const DAY_MS = 86_400_000;
/** Files one developer may add in 24 hours (V5-24 abuse limits). */
const MOST_A_DAY = 100;
/** Super Admin asks for one by its id: then also one of the test accounts. */
const sees = (member: AuthMember) => (member.role === 'SUPER_ADMIN' ? withTests(member) : actorOf(member));
const TYPE: Record<LockerFileKind, string> = { PHOTO: 'image/webp', PDF: 'application/pdf' };
const over = (door: { state: string; endsAt: Date | null }) => door.state === 'OPEN' && door.endsAt !== null && door.endsAt <= new Date();

/**
 * Document locker of a project (P3 "7/12, NA order, TP nakso only admin-verified"; V5-24; Phase 7.6). A paper opens only for whom the developer said yes AND
 * Super Admin verified, for some days, through a link that ends after minutes and works only in the login it was made for. Every look is written down.
 * Each step is checked here and once more by the database (locker_door_guard and the row-level security).
 */
@Injectable()
export class LockerService {
  private readonly logger = new Logger('Locker');

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage | null,
    private readonly database: DatabaseService,
    private readonly gone: GoneFilesService,
    private readonly live: LiveEvents,
  ) {}

  // ---------- The developer ----------

  files(member: AuthMember, projectId: string): Promise<LockerFileLine[]> {
    return this.database.run(sees(member), async (db) => {
      await this.own(db, member, projectId);
      return this.papers(db, projectId);
    });
  }

  /** The request body is the file itself. */
  async add(member: AuthMember, projectId: string, paper: LockerPaper, kind: LockerFileKind, body: Readable & { headers: { 'content-length'?: string } }): Promise<{ id: string }> {
    mayAdd(member);
    const storage = this.storage;
    if (!storage) throw refuse('FILES_OFF', HttpStatus.SERVICE_UNAVAILABLE);
    if (Number(body.headers['content-length'] ?? 0) > FILE_RULES[kind].bytes) throw refuse('FILE_TOO_BIG', HttpStatus.PAYLOAD_TOO_LARGE);
    await this.database.run(actorOf(member), (db) => this.room(db, member, projectId, paper));
    const id = timeId();
    const parts = await this.parts(kind, await whole(body, FILE_RULES[kind].bytes));
    try {
      await storeSealed(storage, this.config.hashSecret, id, parts).catch((error: unknown) => {
        alertSuperAdmin(this.logger, `a file could not be stored: ${error instanceof Error ? error.message : 'unknown error'}`, { kind: 'COMPANY', company: 'storage' });
        throw refuse('FILES_OFF', HttpStatus.SERVICE_UNAVAILABLE);
      });
      await this.database.run(actorOf(member), async (db) => {
        // Once more: several files come at the same time.
        await this.room(db, member, projectId, paper);
        await db.lockerFile.create({ data: { id, projectId, paper, kind, bytes: parts.reduce((sum, [, part]) => sum + part.length, 0) } });
      });
    } catch (error) {
      await this.gone.takeAway(id, kind, diaryKey);
      throw error;
    }
    return { id };
  }

  async remove(member: AuthMember, id: string): Promise<void> {
    await this.changed(member, { id, deletedAt: null }, { deletedAt: new Date() });
  }

  async restore(member: AuthMember, id: string): Promise<void> {
    await this.changed(member, { id, deletedAt: { gte: undoSince() } }, { deletedAt: null });
  }

  /** Of one project; without: of all his projects (Phase 7.8). */
  doors(member: AuthMember, projectId: string | null, page: ListQuery): Promise<ListPage<DoorLine & { project: { id: string; name: string | null } }>> {
    return this.database.run(actorOf(member), async (db) => {
      if (projectId) await this.own(db, member, projectId);
      const where: Prisma.LockerDoorWhereInput = projectId ? { projectId } : { project: { company: { ownerId: member.userId }, deletedAt: null } };
      const found = await readListPage(member.role, page, 'desc', ({ where: from, ...rest }) => db.lockerDoor.findMany({ where: { AND: [where, from] }, ...rest, include: { project: { select: { id: true, name: true } } } }), () => db.lockerDoor.count({ where }));
      const lines = await this.lines(db, found.items);
      return { ...found, items: lines.map((l, i) => ({ ...l, project: found.items[i]!.project })) };
    });
  }

  /** Who looked at which paper, the newest first. */
  looks(member: AuthMember, projectId: string, page: ListQuery): Promise<ListPage<LookLine>> {
    return this.database.run(sees(member), async (db) => {
      await this.own(db, member, projectId);
      const where: Prisma.LockerLookWhereInput = { projectId };
      const found = await readListPage(member.role, page, 'desc', ({ where: from, ...rest }) => db.lockerLook.findMany({ where: { AND: [where, from] }, ...rest }), () => db.lockerLook.count({ where }));
      const people = await this.people(db, found.items.flatMap((l) => l.doorId ?? []));
      return { ...found, items: found.items.map((l) => ({ id: l.id, name: people.find((p) => p.id === l.doorId)?.name ?? null, paper: l.paper as LockerPaper, at: l.at.toISOString() })) };
    });
  }

  // ---------- Who asks ----------

  /** With the own request, the newest one. Not up, or without a paper and never asked = it is not there. */
  mine(member: AuthMember, projectId: string): Promise<LockerPageView> {
    return this.database.run(actorOf(member), async (db) => {
      const row = await db.lockerDoor.findFirst({ where: { projectId, userId: member.userId }, orderBy: { id: 'desc' } });
      const [card] = await db.$queryRaw<{ name: string | null; company: string | null; own: boolean }[]>`SELECT * FROM locker_card(${projectId}::uuid)`;
      const papers = card ? ((await lockerPapers(db, [projectId])).get(projectId) ?? []) : [];
      if (!row && papers.length === 0) throw refuse('LOCKER_GONE', HttpStatus.NOT_FOUND);
      return { name: card?.name ?? null, company: card?.company ?? null, own: card?.own ?? false, papers, door: row && (await this.myDoor(db, row)) };
    });
  }

  myDoors(member: AuthMember, page: ListQuery): Promise<ListPage<MyDoor>> {
    return this.database.run(actorOf(member), async (db) => {
      const where: Prisma.LockerDoorWhereInput = { userId: member.userId };
      const found = await readListPage(member.role, page, 'desc', ({ where: from, ...rest }) => db.lockerDoor.findMany({ where: { AND: [where, from] }, ...rest }), () => db.lockerDoor.count({ where }));
      const name = await this.projects(db, found.items);
      // The papers stand on the page of the project: a list has only where it stands.
      return { ...found, items: found.items.map((row) => ({ ...door(row), project: { id: row.projectId, name: name(row.id) }, files: [] })) };
    });
  }

  async ask(member: AuthMember, projectId: string): Promise<void> {
    mayAdd(member);
    const id = await this.database.run(actorOf(member), async (db) => {
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`locker:${member.userId}`}, 0))`;
      const [card] = await db.$queryRaw<{ own: boolean }[]>`SELECT own FROM locker_card(${projectId}::uuid)`;
      if (!card || card.own || !(await lockerPapers(db, [projectId])).has(projectId)) throw refuse('LOCKER_GONE', HttpStatus.NOT_FOUND);
      const last = await db.lockerDoor.findFirst({ where: { projectId, userId: member.userId, state: { in: ACTIVE } } });
      if (last && !over(last)) throw refuse('LOCKER_CHANGED', HttpStatus.CONFLICT);
      if ((await db.lockerDoor.count({ where: { userId: member.userId, createdAt: { gt: new Date(Date.now() - DAY_MS) } } })) >= LOCKER.asks) throw refuse('LOCKER_DAY_FULL', HttpStatus.TOO_MANY_REQUESTS);
      if (last) await db.lockerDoor.update({ where: { id: last.id }, data: { state: 'CLOSED' } });
      return (await db.lockerDoor.create({ data: { projectId, userId: member.userId } })).id;
    });
    await this.tell(id, member.userId);
  }

  // ---------- Super Admin ----------

  /** `test`: only those of the test accounts; without it none of them. `only`: this one alone, `late`: waits a day or longer (lines of the dashboard). */
  queue(member: AuthMember, { show, test, only, late }: DoorFilter, page: ListQuery): Promise<ListPage<AdminDoorLine>> {
    const waits = only === undefined && (show ?? 'WAITING') === 'WAITING';
    const where: Prisma.LockerDoorWhereInput = {
      AND: [
        only ? { id: only } : waits ? { state: 'AGREED' } : show === 'OPEN' ? { state: 'OPEN', endsAt: { gt: new Date() } } : {},
        test ? { isTest: true } : {},
        late ? { agreedAt: { lte: new Date(Date.now() - DAY_MS) } } : {},
      ],
    };
    return this.database.run(test ? withTests(member) : actorOf(member), async (db) => {
      const found = await readListPage(member.role, page, waits ? 'asc' : 'desc', ({ where: from, ...rest }) => db.lockerDoor.findMany({ where: { AND: [where, from] }, include: { project: { select: { id: true, name: true, company: { select: { name: true } } } } }, ...rest }), () => db.lockerDoor.count({ where }));
      const lines = await this.lines(db, found.items);
      return { ...found, items: found.items.map((row, i) => ({ ...(lines[i] as DoorLine), userId: row.userId, project: { id: row.project.id, name: row.project.name }, company: row.project.company.name, agreedAt: row.agreedAt?.toISOString() ?? null })) };
    });
  }

  // ---------- Decide ----------

  /** AGREED / REFUSED by the developer; OPEN / REFUSED by Super Admin; CLOSED by each of the three. Who may do what is the rule of the database, checked here first. */
  async step(member: AuthMember, id: string, to: 'AGREED' | 'OPEN' | 'REFUSED' | 'CLOSED'): Promise<void> {
    const admin = member.role === 'SUPER_ADMIN';
    if (!admin) mayAdd(member);
    await this.database.run(sees(member), async (db) => {
      await db.$queryRaw`SELECT id FROM locker_doors WHERE id = ${id}::uuid FOR UPDATE`;
      const row = await db.lockerDoor.findFirst({ where: { id } });
      const developer = row !== null && member.role === 'DEVELOPER' && (await db.project.count({ where: { id: row.projectId, company: { ownerId: member.userId } } })) > 0;
      const self = row?.userId === member.userId;
      if (!row || (!admin && !developer && !self)) throw refuse('LOCKER_GONE', HttpStatus.NOT_FOUND);
      const from = admin ? { OPEN: ['AGREED'], REFUSED: ['AGREED'], CLOSED: ['OPEN'], AGREED: [] } : developer ? { AGREED: ['ASKED'], REFUSED: ['ASKED'], CLOSED: ['AGREED', 'OPEN'], OPEN: [] } : { CLOSED: ACTIVE, AGREED: [], OPEN: [], REFUSED: [] };
      if (!(from[to] as string[]).includes(row.state)) throw refuse('LOCKER_CHANGED', HttpStatus.CONFLICT);
      await db.lockerDoor.update({ where: { id }, data: { state: to, ...(to === 'OPEN' ? { endsAt: new Date(Date.now() + LOCKER.days * DAY_MS) } : {}) } });
      if (admin) await writeAudit(db, { actorUserId: member.userId, actorRole: member.role, action: to === 'OPEN' ? 'locker.open' : to === 'REFUSED' ? 'locker.refused' : 'locker.closed', entityType: 'project', entityId: row.projectId, details: { door: id } });
    });
    await this.tell(id, member.userId);
  }

  // ---------- Staff with "verify.documents" (Phase 9.8): only to look ----------

  /** The projects that have papers. */
  async shelves(by: AuthMember, q: string, page: ListQuery): Promise<ListPage<Shelf>> {
    return this.database.run(actorOf(by), async (db) => {
      const found = await readListPage(
        by.role,
        page,
        'desc',
        ({ where, take, skip, orderBy }) => {
          const past = where.id && 'lt' in where.id ? Prisma.sql`WHERE s.id < ${where.id.lt}::uuid` : where.id && 'gt' in where.id ? Prisma.sql`WHERE s.id > ${where.id.gt}::uuid` : Prisma.empty;
          return db.$queryRaw<Omit<Shelf, 'papers'>[]>`SELECT s.* FROM locker_shelves(${q}) s ${past} ORDER BY s.id ${orderBy.id === 'asc' ? Prisma.sql`ASC` : Prisma.sql`DESC`} LIMIT ${take} OFFSET ${skip ?? 0}`;
        },
        async () => Number((await db.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM locker_shelves(${q})`)[0]?.n ?? 0),
      );
      const papers = await lockerPapers(db, found.items.map((s) => s.id));
      return { ...found, items: found.items.map((s) => ({ ...s, papers: papers.get(s.id) ?? [] })) };
    });
  }

  shelf(by: AuthMember, projectId: string): Promise<Shelf & { files: LockerFileLine[] }> {
    return this.database.run(sees(by), async (db) => {
      const [row] = await db.$queryRaw<Omit<Shelf, 'papers'>[]>`SELECT s.* FROM locker_shelves('') s WHERE s.id = ${projectId}::uuid`;
      if (!row) throw refuse('LOCKER_GONE', HttpStatus.NOT_FOUND);
      const files = await this.papers(db, projectId);
      return { ...row, papers: LOCKER_PAPERS.filter((p) => files.some((f) => f.paper === p)), files };
    });
  }

  /** One paper, with the reason in the change log before there is a link at all. */
  async look(by: AuthMember, id: string, reason: string): Promise<{ url: string; until: string }> {
    const { projectId, paper } = await this.seen(by, id);
    await this.database.run(sees(by), async (db) => {
      const [row] = await db.$queryRaw<{ name: string | null }[]>`SELECT s.name FROM locker_shelves('') s WHERE s.id = ${projectId}::uuid`;
      await writeAudit(db, { actorUserId: by.userId, actorRole: by.role, action: 'locker.look', entityType: 'project', entityId: projectId, details: { project: row?.name ?? null, paper, reason } });
    });
    return this.linkFor(by, id);
  }

  // ---------- Look ----------

  /** A link to one file: for this login only, and only for some minutes. Whoever gets it copied sees nothing. */
  async link(member: AuthMember, id: string): Promise<{ url: string; until: string }> {
    await this.seen(member, id);
    return this.linkFor(member, id);
  }

  private linkFor(member: AuthMember, id: string): { url: string; until: string } {
    const until = Math.floor(Date.now() / 1000) + LOCKER.minutes * 60;
    return { url: `/api/v1/locker/open/${id}?until=${until}&sig=${this.sign(member, id, until)}`, until: new Date(until * 1000).toISOString() };
  }

  /** The file, opened. Asked again whether they may, so "taken back" works also for a link that is still good; then the look is written down. */
  async open(member: AuthMember, id: string, until: number, sig: string): Promise<{ type: string; file: Buffer }> {
    if (until * 1000 <= Date.now() || !sameHash(sig, this.sign(member, id, until))) throw refuse('LOCKER_GONE', HttpStatus.NOT_FOUND);
    const { kind, projectId, paper, doorId, own } = await this.seen(member, id);
    const size: FileSize = kind === 'PDF' ? 'file' : 'big';
    const sealed = await this.storage?.get(diaryKey(id, size)).then((found) => found && buffer(found.body)).catch((error: unknown) => {
      this.logger.error(`File not read: ${error instanceof Error ? error.message : 'unknown error'}`);
      throw refuse('FILES_OFF', HttpStatus.SERVICE_UNAVAILABLE);
    });
    const file = sealed && decryptFile(this.config.hashSecret, `${id}/${size}`, sealed);
    if (!file) throw refuse('FILE_GONE', HttpStatus.NOT_FOUND);
    // First written down, then shown: without the line nobody gets the paper. Nothing comes back from the insert (who looks may not read the list).
    if (!own) await this.database.run(sees(member), (db) => db.lockerLook.createMany({ data: [{ id: timeId(), fileId: id, projectId, paper, doorId, userId: member.userId }] }));
    return { type: TYPE[kind], file };
  }

  // ----------

  private sign(member: AuthMember, id: string, until: number): string {
    return keyedHash(this.config.hashSecret, 'locker-link', `${id}/${member.userId}/${until}`);
  }

  /** The file for whoever may see it right now; for everybody else it is not there. */
  private async seen(member: AuthMember, id: string): Promise<{ kind: LockerFileKind; projectId: string; paper: LockerPaper; doorId: string | null; own: boolean }> {
    const admin = member.role === 'SUPER_ADMIN' || (member.role === 'STAFF' && member.rights.includes('verify.documents'));
    if (!admin) mayAdd(member);
    return this.database.run(sees(member), async (db) => {
      const row = await db.lockerFile.findFirst({ where: { id, deletedAt: null } });
      const own = row !== null && member.role === 'DEVELOPER' && (await db.project.count({ where: { id: row.projectId, deletedAt: null, company: { ownerId: member.userId } } })) > 0;
      const open = row && !own && !admin ? await db.lockerDoor.findFirst({ where: { projectId: row.projectId, userId: member.userId, state: 'OPEN', endsAt: { gt: new Date() } }, select: { id: true } }) : null;
      if (!row || (!own && !admin && !open)) throw refuse('LOCKER_GONE', HttpStatus.NOT_FOUND);
      return { kind: row.kind as LockerFileKind, projectId: row.projectId, paper: row.paper as LockerPaper, doorId: open?.id ?? null, own };
    });
  }

  /** The name of the project behind each own request; null = it is not up now. */
  private async projects(db: Db, rows: { id: string }[]): Promise<(id: string) => string | null> {
    const names = rows.length ? await db.$queryRaw<{ id: string; name: string | null }[]>`SELECT * FROM locker_projects(${rows.map((r) => r.id)}::uuid[])` : [];
    return (id) => names.find((n) => n.id === id)?.name ?? null;
  }

  private async myDoor(db: Db, row: Prisma.LockerDoorGetPayload<object>): Promise<MyDoor> {
    const shown = door(row);
    return { ...shown, project: { id: row.projectId, name: (await this.projects(db, [row]))(row.id) }, files: shown.state === 'OPEN' ? await this.papers(db, row.projectId) : [] };
  }

  private async papers(db: Db, projectId: string): Promise<LockerFileLine[]> {
    const rows = await db.lockerFile.findMany({ where: { projectId, deletedAt: null }, orderBy: { id: 'asc' }, take: LOCKER_PAPERS.length * LOCKER.most });
    return rows.map((f) => ({ id: f.id, paper: f.paper as LockerPaper, kind: f.kind as LockerFileKind, bytes: f.bytes, at: f.createdAt.toISOString() }));
  }

  private people(db: Db, ids: string[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return db.$queryRaw<{ id: string; name: string; phone_encrypted: string | null; role: MemberRole; city: string | null; away: boolean }[]>`SELECT * FROM locker_people(${[...new Set(ids)]}::uuid[])`;
  }

  private async lines(db: Db, rows: Prisma.LockerDoorGetPayload<object>[]): Promise<DoorLine[]> {
    const ids = rows.map((r) => r.id);
    const people = await this.people(db, ids);
    const looks = ids.length ? await db.lockerLook.groupBy({ by: ['doorId'], where: { doorId: { in: ids } }, _count: { id: true }, _max: { at: true } }) : [];
    return rows.map((row) => {
      const who = people.find((p) => p.id === row.id);
      const seen = looks.find((l) => l.doorId === row.id);
      return {
        ...door(row),
        name: who && !who.away ? who.name : null,
        phone: who?.phone_encrypted ? decryptText(this.config.hashSecret, 'phone', who.phone_encrypted) : null,
        role: who?.role ?? 'CUSTOMER',
        city: who?.city ?? null,
        looks: seen?._count.id ?? 0,
        lastLook: seen?._max.at?.toISOString() ?? null,
      };
    });
  }

  private async changed(member: AuthMember, where: Prisma.LockerFileWhereInput, data: { deletedAt: Date | null }): Promise<void> {
    mayAdd(member);
    const { count } = await this.database.run(actorOf(member), (db) => db.lockerFile.updateMany({ where: { ...where, project: { deletedAt: null, company: { ownerId: member.userId } } }, data }));
    if (count === 0) throw refuse('LOCKER_GONE', HttpStatus.NOT_FOUND);
  }

  private async room(db: Db, member: AuthMember, projectId: string, paper: LockerPaper): Promise<void> {
    await this.own(db, member, projectId);
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`locker-files:${member.userId}`}, 0))`;
    if ((await db.lockerFile.count({ where: { project: { company: { ownerId: member.userId } }, createdAt: { gt: new Date(Date.now() - DAY_MS) } } })) >= MOST_A_DAY) throw refuse('FILES_TOO_MANY', HttpStatus.TOO_MANY_REQUESTS);
    if ((await db.lockerFile.count({ where: { projectId, paper, deletedAt: null } })) >= LOCKER.most) throw refuse('FILES_FULL', HttpStatus.CONFLICT);
  }

  /** His own project, or any of a developer for Super Admin; everything else reads as "not there". */
  private async own(db: Db, member: AuthMember, id: string): Promise<void> {
    const row = await db.project.findFirst({ where: { id, deletedAt: null, type: { not: null }, ...(member.role === 'SUPER_ADMIN' ? {} : { company: { ownerId: member.userId } }) }, select: { id: true } });
    if (!row) throw refuse('PROJECT_GONE', HttpStatus.NOT_FOUND);
  }

  private async parts(kind: LockerFileKind, file: Buffer): Promise<[FileSize, Buffer][]> {
    if (kind === 'PDF') {
      if (!pdfIsSafe(file)) throw refuse('FILE_NOT_PDF', HttpStatus.UNPROCESSABLE_ENTITY);
      return [['file', file]];
    }
    const photo = await readyPhoto(file, { mark: false });
    if (!photo) throw refuse('FILE_NOT_PHOTO', HttpStatus.UNPROCESSABLE_ENTITY);
    return [['big', photo.big], ['small', photo.small]];
  }

  /** Everybody else whose open screen shows this door. */
  private async tell(id: string, by: string): Promise<void> {
    const [who] = await this.database.run({ kind: 'system', reason: 'whose papers were asked for' }, (db) => db.$queryRaw<{ developer: string; person: string }[]>`SELECT * FROM locker_watchers(${id}::uuid)`);
    for (const userId of who ? [who.developer, who.person] : []) if (userId !== by) this.live.tell(userId, 'projects');
  }
}

function door(row: { id: string; state: string; createdAt: Date; endsAt: Date | null; closedBy: string | null }): Door {
  return { id: row.id, state: over(row) ? 'OVER' : (row.state as DoorState), at: row.createdAt.toISOString(), endsAt: row.endsAt?.toISOString() ?? null, closedBy: row.closedBy as Door['closedBy'] };
}
