import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import type { Db } from '../database/database.service.js';
import { ON_TOP, PROMOTED } from '../featured/featured-now.js';
import { Prisma } from '../generated/prisma/client.js';

/**
 * A page of the Directory: every day in another order, so nobody is always the last one. `id` = the column of the public id, `from` = where they
 * come from, with the condition who may be shown.
 * `first` = those ids stand before all the others (V4-8: two that paid, Phase 11.9).
 */
export function dailyPage<Row extends { id: string }>(db: Db, page: ListQuery, id: Prisma.Sql, columns: Prisma.Sql, from: Prisma.Sql, first: string[] = []): Promise<ListPage<Row>> {
  const place = (of: Prisma.Sql) => Prisma.sql`((CASE WHEN ${of}::uuid = ANY (${first}::uuid[]) THEN '0' ELSE '1' END) || md5(${of}::text || current_date::text))`;
  return readListPage<Row>(
    null,
    page,
    'asc',
    ({ where: { id: at }, orderBy, take, skip }) => {
      const last = at && ('gt' in at ? at.gt : at.lt);
      const up = orderBy.id === 'asc';
      const after = last ? Prisma.sql`AND ${place(id)} ${up ? Prisma.sql`>` : Prisma.sql`<`} ${place(Prisma.sql`${last}`)}` : Prisma.empty;
      return db.$queryRaw<Row[]>`SELECT ${columns} ${from} ${after} ORDER BY ${place(id)} ${up ? Prisma.sql`ASC` : Prisma.sql`DESC`} LIMIT ${take} OFFSET ${skip}`;
    },
    async () => Number((await db.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n ${from}`)[0]?.n ?? 0),
  );
}
/** Of the same list those that paid for it: two, every day other ones. */
export async function promotedOf(db: Db, id: Prisma.Sql, from: Prisma.Sql, turn = Prisma.sql`current_date`): Promise<string[]> {
  const rows = await db.$queryRaw<{ id: string }[]>`SELECT ${id} AS id ${from} AND ${PROMOTED} ORDER BY md5(${id}::text || (${turn})::text || 'top') LIMIT ${ON_TOP}`;
  return rows.map((r) => r.id);
}
