import type { EventKind } from '@aangan/validation';
import type { ListPage, ListQuery } from '../common/list-page.js';
import { readListPage } from '../common/list-page.js';
import type { Db } from '../database/database.service.js';
import { fileLink } from '../files/file-links.js';
import { Prisma } from '../generated/prisma/client.js';
import { type Names, names } from '../listings/listing-view.js';

/** One event on its card (Phase 10.13). */
export interface EventLine {
  id: string;
  kind: EventKind;
  title: Names;
  by: string | null;
  /** null = everywhere. */
  city: Names | null;
  place: string | null;
  startsAt: string;
  endsAt: string;
  photo: { big: string; small: string } | null;
}
export interface EventFull extends EventLine {
  about: Names;
  link: string | null;
}

const { sql } = Prisma;
export const EVENT_ROW = { city: { select: { id: true, nameEn: true, nameHi: true, nameGu: true } }, owner: { select: { fullName: true } } } as const satisfies Prisma.SiteEventInclude;
export type EventRow = Prisma.SiteEventGetPayload<{ include: typeof EVENT_ROW }>;

export const eventLine = (secret: string, e: EventRow): EventLine => ({
  id: e.id,
  kind: e.kind as EventKind,
  title: { en: e.titleEn, hi: e.titleHi, gu: e.titleGu },
  by: e.byName,
  city: e.city && names(e.city),
  place: e.place,
  startsAt: e.startsAt.toISOString(),
  endsAt: e.endsAt.toISOString(),
  photo: e.photoId ? { big: fileLink(secret, e.photoId, 'big'), small: fileLink(secret, e.photoId, 'small') } : null,
});
export const eventFull = (secret: string, e: EventRow): EventFull => ({ ...eventLine(secret, e), about: { en: e.aboutEn, hi: e.aboutHi, gu: e.aboutGu }, link: e.link });

/** A page of `site_events e` by the day they start: what comes next first, or (`last`) what was last first. */
export async function eventPage(db: Db, role: string | null, page: ListQuery, where: Prisma.Sql, last = false): Promise<ListPage<EventRow>> {
  const found = await readListPage<{ id: string }>(
    role,
    page,
    last ? 'desc' : 'asc',
    ({ where: { id: at }, orderBy, take, skip }) => {
      const from = at && ('gt' in at ? at.gt : at.lt);
      const up = orderBy.id === 'asc';
      const after = from ? sql`AND (e.starts_at, e.id) ${up ? sql`>` : sql`<`} (SELECT x.starts_at, x.id FROM site_events x WHERE x.id = ${from}::uuid)` : Prisma.empty;
      return db.$queryRaw<{ id: string }[]>`SELECT e.id FROM site_events e WHERE ${where} ${after} ORDER BY e.starts_at ${up ? sql`ASC` : sql`DESC`}, e.id ${up ? sql`ASC` : sql`DESC`} LIMIT ${take} OFFSET ${skip}`;
    },
    async () => Number((await db.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM site_events e WHERE ${where}`)[0]?.n ?? 0),
  );
  const rows = found.items.length ? await db.siteEvent.findMany({ where: { id: { in: found.items.map((r) => r.id) } }, include: EVENT_ROW }) : [];
  return { ...found, items: found.items.flatMap(({ id }) => rows.filter((r) => r.id === id)) };
}
