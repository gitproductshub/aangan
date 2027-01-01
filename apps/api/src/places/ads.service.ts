import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { BannerKind, EventKind } from '@aangan/validation';
import { withTests } from '../admin/members.service.js';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { fileLink } from '../files/file-links.js';
import { type AccountRole, Prisma } from '../generated/prisma/client.js';
import { refuse } from '../listings/listing-refusal.js';
import { type Names, names } from '../listings/listing-view.js';
import { LiveEvents } from '../live/live-events.js';
import type { AdOf } from './my-places.service.js';

export const AD_TABS = ['asked', 'yes'] as const;
export type AdTab = (typeof AD_TABS)[number];
/** A banner or an event that a member asked for, as Super Admin sees it. */
export interface AdRow {
  id: string;
  of: AdOf;
  kind: BannerKind | EventKind;
  title: string;
  /** The second line of a banner, or what an event is about. */
  text: string | null;
  by: string | null;
  city: Names | null;
  place: string | null;
  price: string | null;
  startsAt: string | null;
  endsAt: string | null;
  link: string | null;
  photo: { big: string; small: string } | null;
  askedAt: string;
  owner: { id: string; fullName: string; role: AccountRole };
  /** Paid until then; null = he has not paid yet. */
  until: string | null;
  /** Its payment is looked at. */
  checked: boolean;
}

/** `a` = site_banners or site_events. Without its photo a banner is not complete; what is over needs nobody any more. */
const WHERE: Record<AdTab, Prisma.Sql> = { asked: Prisma.sql`a.ask = 'ASKED'`, yes: Prisma.sql`a.ask = 'YES'` };
const both = (tab: AdTab, test: boolean) => Prisma.sql`(
  SELECT a.id, 'BANNER' AS of FROM site_banners a WHERE a.deleted_at IS NULL AND a.photo_id IS NOT NULL AND a.is_test = ${test} AND ${WHERE[tab]}
  UNION ALL SELECT a.id, 'EVENT' FROM site_events a WHERE a.deleted_at IS NULL AND a.ends_at > now() AND a.is_test = ${test} AND ${WHERE[tab]})`;
const OWNER = { owner: { select: { id: true, fullName: true, role: true } } } as const;

/** Super Admin > Featured > Advertising (P1 "Banner management for local advertisers and seminar events"; Phase 11.9): yes or no before anybody pays. */
@Injectable()
export class AdsService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly live: LiveEvents,
  ) {}

  numbers(admin: AuthMember, test: boolean): Promise<Record<AdTab, number>> {
    return this.database.run(withTests(admin), async (db) => ({ asked: await countOf(db, 'asked', test), yes: await countOf(db, 'yes', test) }));
  }

  /** Those that wait: the first one first. Those that run: the newest first. */
  async list(admin: AuthMember, tab: AdTab, test: boolean, page: ListQuery): Promise<ListPage<AdRow>> {
    return this.database.run(withTests(admin), async (db) => {
      const found = await readListPage<{ id: string; of: AdOf }>(
        admin.role,
        page,
        tab === 'asked' ? 'asc' : 'desc',
        ({ where: { id: at }, orderBy, skip, take }) => {
          const last = at && ('gt' in at ? at.gt : at.lt);
          const up = orderBy.id === 'asc';
          return db.$queryRaw`SELECT x.id, x.of FROM ${both(tab, test)} x ${last ? Prisma.sql`WHERE x.id ${up ? Prisma.sql`>` : Prisma.sql`<`} ${last}::uuid` : Prisma.empty} ORDER BY x.id ${up ? Prisma.sql`ASC` : Prisma.sql`DESC`} LIMIT ${take} OFFSET ${skip}`;
        },
        () => countOf(db, tab, test),
      );
      const ids = (of: AdOf) => found.items.flatMap((r) => (r.of === of ? [r.id] : []));
      const banners = await db.siteBanner.findMany({ where: { id: { in: ids('BANNER') } }, include: OWNER });
      const events = await db.siteEvent.findMany({ where: { id: { in: ids('EVENT') } }, include: { ...OWNER, city: { select: { nameEn: true, nameHi: true, nameGu: true } } } });
      const rows = [
        ...banners.map((b) => this.row(b, { of: 'BANNER', kind: b.kind as BannerKind, title: b.title, text: b.line, city: null, price: b.price, startsAt: null, endsAt: null })),
        ...events.map((e) => this.row(e, { of: 'EVENT', kind: e.kind as EventKind, title: e.titleEn, text: e.aboutEn, city: e.city && names(e.city), price: null, startsAt: e.startsAt.toISOString(), endsAt: e.endsAt.toISOString() })),
      ];
      return { ...found, items: found.items.flatMap(({ id }) => rows.filter((r) => r.id === id)) };
    });
  }

  /** From now on he can pay for it; with the payment it stands on the website. */
  yes(admin: AuthMember, of: AdOf, id: string): Promise<void> {
    return this.decide(admin, of, id, null);
  }
  /** Not wanted, or stopped: it is off the website at once. The member reads why; what he paid for stays his when he puts it right. */
  no(admin: AuthMember, of: AdOf, id: string, reason: string): Promise<void> {
    return this.decide(admin, of, id, reason);
  }

  private async decide(admin: AuthMember, of: AdOf, id: string, reason: string | null): Promise<void> {
    const ownerId = await this.database.run(withTests(admin), async (db) => {
      const where = { id, deletedAt: null, ask: { in: reason === null ? ['ASKED'] : ['ASKED', 'YES'] } };
      const change = { where: of === 'BANNER' ? { ...where, photoId: { not: null } } : where, data: reason === null ? { ask: 'YES', shown: true, noReason: null } : { ask: 'NO', shown: false, noReason: reason } };
      const { count } = of === 'BANNER' ? await db.siteBanner.updateMany(change) : await db.siteEvent.updateMany(change);
      // Two at the same moment, or the member took it away.
      if (count === 0) throw refuse('AD_DECIDED', HttpStatus.CONFLICT);
      const row = of === 'BANNER' ? await db.siteBanner.findUniqueOrThrow({ where: { id }, select: { title: true, ownerId: true } }) : await db.siteEvent.findUniqueOrThrow({ where: { id }, select: { titleEn: true, ownerId: true } });
      const owner = row.ownerId ?? '';
      await writeAudit(db, { actorUserId: admin.userId, actorRole: admin.role, action: reason === null ? 'ad.yes' : 'ad.no', entityType: 'user', entityId: owner, details: { of, name: 'title' in row ? row.title : row.titleEn, ...(reason && { reason }) } });
      return owner;
    });
    this.live.tell(ownerId, 'payments');
  }

  private row(a: AdBase, own: Pick<AdRow, 'of' | 'kind' | 'title' | 'text' | 'city' | 'price' | 'startsAt' | 'endsAt'>): AdRow {
    const link = (size: 'big' | 'small') => fileLink(this.config.hashSecret, a.photoId ?? '', size);
    const until = a.paidUntil && a.paidUntil > new Date() ? a.paidUntil : null;
    return {
      ...own,
      id: a.id,
      by: a.byName,
      place: a.place,
      link: a.link,
      photo: a.photoId ? { big: link('big'), small: link('small') } : null,
      askedAt: (a.askedAt ?? a.createdAt).toISOString(),
      owner: a.owner!,
      until: until && (a.pendingId === null && own.endsAt ? own.endsAt : until.toISOString()),
      checked: until !== null && a.pendingId !== null,
    };
  }
}
type AdBase = Pick<Prisma.SiteBannerGetPayload<{ include: typeof OWNER }>, 'id' | 'byName' | 'place' | 'photoId' | 'askedAt' | 'createdAt' | 'owner' | 'paidUntil' | 'pendingId'> & { link: string | null };
const countOf = async (db: Db, tab: AdTab, test: boolean): Promise<number> => Number((await db.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM ${both(tab, test)} x`)[0]?.n ?? 0);
