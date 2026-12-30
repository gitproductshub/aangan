import { HttpException, HttpStatus } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { PAGE_SIZE, PAGE_SIZES, pageSizesFor } from '@aangan/validation';

/**
 * One page of a panel list (V5-35: 10 / 20 / 50, Super Admin and staff also 100). Page numbers without an offset over the
 * whole table (CLAUDE.md section 21): the screen says where it stands (`cursor` = the last or first row it shows) and how
 * many pages to jump over (at most 3: only near pages, the first and the last have a button), so page 5,000 is as fast as
 * page 2. Every list DTO extends this; the service calls `readListPage`.
 */
export class ListQuery {
  @IsOptional()
  @Type(() => Number)
  @IsIn(PAGE_SIZES)
  limit?: number;

  /** The page after this row; with `back` the page before it. Nothing = the first page. */
  @IsOptional()
  @IsUUID()
  cursor?: string;

  @IsOptional()
  @IsIn(['1'])
  back?: '1';

  /** Pages to jump over from the cursor. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(3)
  skip?: number;

  /** The last page. */
  @IsOptional()
  @IsIn(['1'])
  end?: '1';
}

export interface ListPage<T> {
  items: T[];
  /** The last row when more rows follow, else null. */
  nextCursor: string | null;
  /** Rows of the whole list with these filters. */
  total: number;
}

/** A list of something that is not there yet (the team of a company without a name). */
export const emptyPage = <T>(): ListPage<T> => ({ items: [], nextCursor: null, total: 0 });

/** Work that waits a day or longer is late (Super Admin > Home > "To do today"). */
export const LATE_MS = 24 * 3_600_000;
/** The queues of Super Admin: `late` = only what waits a day or longer. */
export class QueueQuery extends ListQuery {
  @IsOptional()
  @IsIn(['1'])
  late?: '1';
}
/** The filter of `late` on the day somebody asked. */
export const lateWhere = (late?: '1') => (late ? { createdAt: { lte: new Date(Date.now() - LATE_MS) } } : {});

type IdFilter = { id?: { lt: string } | { gt: string } };
export interface ListRead {
  where: IdFilter;
  orderBy: { id: 'asc' | 'desc' };
  skip: number;
  take: number;
}

/** Reads one page of a list ordered by id (UUID v7 = time order). `read` and `count` get the list's own filters added by the caller. */
export async function readListPage<Row extends { id: string }>(
  /** null = nobody is logged in (public website: always 20). */
  role: string | null,
  query: ListQuery,
  order: 'asc' | 'desc',
  read: (args: ListRead) => Promise<Row[]>,
  count: () => Promise<number>,
): Promise<ListPage<Row>> {
  const limit = query.limit ?? PAGE_SIZE;
  // The limit is checked here too, per role: a member cannot ask for 100 by changing the address (V5-35).
  if (!pageSizesFor(role).includes(limit)) {
    throw new HttpException({ statusCode: HttpStatus.BAD_REQUEST, code: 'PAGE_SIZE_NOT_ALLOWED' }, HttpStatus.BAD_REQUEST);
  }
  const total = await count();
  const turned = query.end === '1' || (query.back === '1' && query.cursor !== undefined);
  const direction = turned === (order === 'asc') ? 'desc' : 'asc';
  const cursor = query.end === '1' ? undefined : query.cursor;
  const size = query.end === '1' ? ((Math.max(total, 1) - 1) % limit) + 1 : limit;
  const rows = await read({
    where: cursor ? { id: direction === 'desc' ? { lt: cursor } : { gt: cursor } } : {},
    orderBy: { id: direction },
    skip: cursor ? (query.skip ?? 0) * limit : 0,
    take: turned ? size : size + 1,
  });
  const items = rows.slice(0, size);
  if (turned) items.reverse();
  // Going back, there is always a next page: the one we came from.
  const more = turned ? query.end !== '1' && items.length > 0 : rows.length > size;
  return { items, nextCursor: more ? (items[items.length - 1]?.id ?? null) : null, total };
}
