import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import type { Db } from '../database/database.service.js';
import { Prisma } from '../generated/prisma/client.js';

/**
 * A page of the Directory: every day in another order, so nobody is always the last one. `id` = the column of the public id, `from` = where they
 * come from, with the condition who may be shown.
 */
export function dailyPage<Row extends { id: string }>(db: Db, page: ListQuery, id: Prisma.Sql, columns: Prisma.Sql, from: Prisma.Sql): Promise<ListPage<Row>> {
  const place = (of: Prisma.Sql) => Prisma.sql`md5(${of}::text || current_date::text)`;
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
