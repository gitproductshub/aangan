import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { type EnquiryState, type InvestAsk, type LandAsk, PARTNER, PARTNER_KINDS, type PartnerKind } from '@aangan/validation';
import { actorOf, type MemberRole } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { decryptText, encryptText } from '../common/crypto.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';
import { LiveEvents } from '../live/live-events.js';

export type PartnerDetails = InvestAsk | LandAsk;
/** The page where one asks; `asked` = the own one, the newest. */
export interface PartnerPage {
  company: string;
  /** null = the land of the member, with the company as a whole. */
  project: string | null;
  own: boolean;
  asked: { at: string; details: PartnerDetails } | null;
}
/** What a member asked himself. */
export interface MyAsk {
  id: string;
  kind: PartnerKind;
  at: string;
  details: PartnerDetails;
  companyId: string;
  projectId: string | null;
  /** null = not to be opened just now. */
  company: string | null;
  project: string | null;
}
/** For the developer: who asks. */
export interface PartnerLine {
  id: string;
  kind: PartnerKind;
  at: string;
  /** null = the account is not open any more. */
  name: string | null;
  role: MemberRole;
  city: string | null;
  project: { id: string; name: string | null } | null;
  details: PartnerDetails;
  status: EnquiryState;
  /** Not opened yet. */
  fresh: boolean;
}
export interface PartnerFull extends PartnerLine {
  phone: string | null;
  note: string | null;
}

const DAY_MS = 86_400_000;
export const sealedAsk = (secret: string, details: PartnerDetails) => encryptText(secret, 'partner-ask', JSON.stringify(details));
/** So many new ones of each kind; inside the developer's own view of the database. */
export async function freshPartners(db: Db, companyId: string): Promise<Record<PartnerKind, number>> {
  const rows = await db.partnerAsk.groupBy({ by: ['kind'], where: { companyId, status: 'NEW', openedAt: null }, _count: { id: true } });
  return Object.fromEntries(PARTNER_KINDS.map((kind) => [kind, rows.find((r) => r.kind === kind)?._count.id ?? 0])) as Record<PartnerKind, number>;
}

/**
 * Investors ask about a project, land owners ask a developer to build together (P3 Investor, V4-7; Phase 7.7). Name and number go only to that developer;
 * Aangan brings the two together and is not responsible for what they agree on. Checked here and once more by the row-level security.
 */
@Injectable()
export class PartnersService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly live: LiveEvents,
  ) {}

  // ---------- Who asks ----------

  page(member: AuthMember, kind: PartnerKind, id: string): Promise<PartnerPage> {
    return this.database.run(actorOf(member), async (db) => {
      const card = await this.card(db, kind, id);
      const row = await db.partnerAsk.findFirst({ where: { ...target(kind, id), fromId: member.userId }, orderBy: { id: 'desc' } });
      return { ...card, asked: row && { at: row.createdAt.toISOString(), details: this.read(row.detailsEncrypted) } };
    });
  }

  async ask(member: AuthMember, kind: PartnerKind, id: string, details: PartnerDetails): Promise<void> {
    mayAdd(member);
    const made = await this.database.run(actorOf(member), async (db) => {
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`partners:${member.userId}`}, 0))`;
      if ((await this.card(db, kind, id)).own) throw refuse('PARTNER_GONE', HttpStatus.NOT_FOUND);
      // Once about one project: asked before is asked. An owner can have several lands.
      if (kind === 'INVEST' && (await db.partnerAsk.count({ where: { ...target(kind, id), fromId: member.userId } })) > 0) return null;
      if ((await db.partnerAsk.count({ where: { fromId: member.userId, createdAt: { gt: new Date(Date.now() - DAY_MS) } } })) >= PARTNER.asks) throw refuse('PARTNER_DAY_FULL', HttpStatus.TOO_MANY_REQUESTS);
      // Of a project the database writes its own company (partner_ask_guard).
      const to = kind === 'INVEST' ? { projectId: id, companyId: id } : { companyId: id };
      return (await db.partnerAsk.create({ data: { ...to, kind, fromId: member.userId, detailsEncrypted: sealedAsk(this.config.hashSecret, details) }, select: { id: true } })).id;
    });
    if (!made) return;
    const [row] = await this.database.run({ kind: 'system', reason: 'who was asked' }, (db) => db.$queryRaw<{ id: string | null }[]>`SELECT partner_watcher(${made}::uuid) AS id`);
    if (row?.id) this.live.tell(row.id, 'enquiries');
  }

  mine(member: AuthMember, page: ListQuery): Promise<ListPage<MyAsk>> {
    return this.database.run(actorOf(member), async (db) => {
      const where: Prisma.PartnerAskWhereInput = { fromId: member.userId };
      const found = await readListPage(member.role, page, 'desc', ({ where: from, ...rest }) => db.partnerAsk.findMany({ where: { AND: [where, from] }, ...rest }), () => db.partnerAsk.count({ where }));
      const ids = found.items.map((r) => r.id);
      const names = ids.length ? await db.$queryRaw<{ id: string; company: string | null; project: string | null }[]>`SELECT * FROM partner_targets(${ids}::uuid[])` : [];
      return {
        ...found,
        items: found.items.map((r) => {
          const of = names.find((n) => n.id === r.id);
          return { id: r.id, kind: r.kind as PartnerKind, at: r.createdAt.toISOString(), details: this.read(r.detailsEncrypted), companyId: r.companyId, projectId: r.projectId, company: of?.company ?? null, project: of?.project ?? null };
        }),
      };
    });
  }

  // ---------- The developer ----------

  list(member: AuthMember, kind: PartnerKind, status: EnquiryState | undefined, page: ListQuery): Promise<ListPage<PartnerLine>> {
    return this.database.run(actorOf(member), async (db) => {
      const where: Prisma.PartnerAskWhereInput = { ...own(member), kind, status };
      const found = await readListPage(member.role, page, 'desc', ({ where: from, ...rest }) => db.partnerAsk.findMany({ where: { AND: [where, from] }, include: PROJECT, ...rest }), () => db.partnerAsk.count({ where }));
      return { ...found, items: (await this.lines(db, found.items)).map(({ line }) => line) };
    });
  }

  /** Who came last, investors and owners of land together, for Home (Phase 7.9). */
  async latest(db: Db, member: AuthMember, n: number): Promise<PartnerLine[]> {
    return (await this.lines(db, await db.partnerAsk.findMany({ where: own(member), include: PROJECT, orderBy: { id: 'desc' }, take: n }))).map(({ line }) => line);
  }

  one(member: AuthMember, id: string): Promise<PartnerFull> {
    return this.database.run(actorOf(member), async (db) => {
      const row = await db.partnerAsk.findFirst({ where: { id, ...own(member) }, include: PROJECT });
      const [found] = row ? await this.lines(db, [row]) : [];
      if (!row || !found) throw refuse('PARTNER_GONE', HttpStatus.NOT_FOUND);
      return { ...found.line, phone: found.phone, note: row.noteEncrypted ? decryptText(this.config.hashSecret, 'partner-note', row.noteEncrypted) : null };
    });
  }

  /** Looked at: it is not counted as new any more. */
  opened(member: AuthMember, id: string): Promise<void> {
    return this.change(member, id, { openedAt: new Date() });
  }

  setStatus(member: AuthMember, id: string, status: EnquiryState): Promise<void> {
    return this.change(member, id, { status });
  }

  setNote(member: AuthMember, id: string, text: string): Promise<void> {
    return this.change(member, id, { noteEncrypted: text ? encryptText(this.config.hashSecret, 'partner-note', text) : null });
  }

  // ----------

  private async change(member: AuthMember, id: string, data: Prisma.PartnerAskUpdateManyMutationInput): Promise<void> {
    mayAdd(member);
    const { count } = await this.database.run(actorOf(member), (db) => db.partnerAsk.updateMany({ where: { id, ...own(member) }, data }));
    if (count === 0) throw refuse('PARTNER_GONE', HttpStatus.NOT_FOUND);
  }

  private async card(db: Db, kind: PartnerKind, id: string): Promise<{ company: string; project: string | null; own: boolean }> {
    const [card] = await db.$queryRaw<{ company: string; project: string | null; own: boolean }[]>`SELECT * FROM partner_card(${kind}, ${id}::uuid)`;
    if (!card) throw refuse('PARTNER_GONE', HttpStatus.NOT_FOUND);
    return card;
  }

  private read(sealed: string): PartnerDetails {
    return JSON.parse(decryptText(this.config.hashSecret, 'partner-ask', sealed) ?? '{"words":null,"amount":null}') as PartnerDetails;
  }

  private async lines(db: Db, rows: Prisma.PartnerAskGetPayload<{ include: typeof PROJECT }>[]): Promise<{ line: PartnerLine; phone: string | null }[]> {
    const people = rows.length ? await db.$queryRaw<{ id: string; name: string; phone_encrypted: string | null; role: MemberRole; city: string | null; away: boolean }[]>`SELECT * FROM partner_people(${rows.map((r) => r.id)}::uuid[])` : [];
    return rows.map((r) => {
      const who = people.find((p) => p.id === r.id);
      return {
        line: {
          id: r.id,
          kind: r.kind as PartnerKind,
          at: r.createdAt.toISOString(),
          name: who && !who.away ? who.name : null,
          role: who?.role ?? 'CUSTOMER',
          city: who?.city ?? null,
          project: r.project,
          details: this.read(r.detailsEncrypted),
          status: r.status as EnquiryState,
          fresh: r.status === 'NEW' && r.openedAt === null,
        },
        phone: who?.phone_encrypted ? decryptText(this.config.hashSecret, 'phone', who.phone_encrypted) : null,
      };
    });
  }
}

const PROJECT = { project: { select: { id: true, name: true } } } as const satisfies Prisma.PartnerAskInclude;
const target = (kind: PartnerKind, id: string): Prisma.PartnerAskWhereInput => ({ kind, ...(kind === 'INVEST' ? { projectId: id } : { companyId: id }) });
/** Of the own company; everybody else's reads as "not there". */
const own = (member: AuthMember): Prisma.PartnerAskWhereInput => ({ company: { ownerId: member.userId } });
