import { Injectable } from '@nestjs/common';
import { SEARCH_BHK } from '@aangan/validation';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import type { Db } from '../database/database.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { openSql } from '../listings/listing-life.js';
import { type Likeness, type PropertyFilter, PropertySearch } from './property-search.js';

const { sql } = Prisma;
type Sql = Prisma.Sql;
interface Place {
  id: string;
  low: boolean;
  approvedAt: Date | null;
  price: bigint | null;
}

/**
 * The orders, each with "what comes after this one". An owner who again and again does not say if a property is still available stands
 * lower (V3-7), but only in the usual order: who asked for the cheapest gets the cheapest.
 */
const ORDERS: Record<NonNullable<PropertyFilter['sort']>, { by: (turned: boolean) => Sql; after: (p: Place, turned: boolean) => Sql }> = {
  NEW: {
    by: (turned) => (turned ? sql`l.low DESC, l.approved_at ASC, l.id ASC` : sql`l.low ASC, l.approved_at DESC, l.id DESC`),
    after: (p, turned) =>
      turned
        ? sql`(l.low < ${p.low} OR (l.low = ${p.low} AND (l.approved_at, l.id) > (${p.approvedAt}::timestamptz, ${p.id}::uuid)))`
        : sql`(l.low > ${p.low} OR (l.low = ${p.low} AND (l.approved_at, l.id) < (${p.approvedAt}::timestamptz, ${p.id}::uuid)))`,
  },
  CHEAP: { by: (turned) => (turned ? sql`l.price DESC, l.id DESC` : sql`l.price ASC, l.id ASC`), after: (p, turned) => byPrice(p, !turned) },
  DEAR: { by: (turned) => (turned ? sql`l.price ASC, l.id ASC` : sql`l.price DESC, l.id DESC`), after: (p, turned) => byPrice(p, turned) },
};
const byPrice = (p: Place, up: boolean): Sql => (up ? sql`(l.price, l.id) > (${p.price}::bigint, ${p.id}::uuid)` : sql`(l.price, l.id) < (${p.price}::bigint, ${p.id}::uuid)`);

/** For LIKE: what the member typed, never a pattern of its own. */
const has = (q: string) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;

@Injectable()
export class PostgresPropertySearch extends PropertySearch {
  async find(db: Db, role: string, filter: PropertyFilter, page: ListQuery, now: Date): Promise<ListPage<{ id: string }>> {
    const where = Prisma.join(conditions(filter, now), ' AND ');
    const order = ORDERS[filter.sort ?? 'NEW'];
    return readListPage(
      role,
      page,
      'desc',
      async ({ where: { id }, orderBy, skip, take }) => {
        const turned = orderBy.id === 'asc';
        const at = id && ('lt' in id ? id.lt : id.gt);
        // Sold or taken away meanwhile: no place to go on from, so the first ones again.
        const from = at ? await db.listing.findUnique({ where: { id: at }, select: { id: true, low: true, approvedAt: true, price: true } }) : null;
        return db.$queryRaw<{ id: string }[]>`SELECT l.id FROM listings l WHERE ${where} ${from ? sql`AND ${order.after(from, turned)}` : Prisma.empty} ORDER BY ${order.by(turned)} LIMIT ${take} OFFSET ${from ? skip : 0}`;
      },
      async () => {
        const [row] = await db.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM listings l WHERE ${where}`;
        return Number(row?.n ?? 0);
      },
    );
  }

  async count(db: Db, wanted: readonly { id: string; filter: PropertyFilter }[], now: Date): Promise<Map<string, number>> {
    if (wanted.length === 0) return new Map();
    const each = wanted.map(({ id, filter }) => sql`SELECT ${id} AS id, (SELECT count(*) FROM listings l WHERE ${Prisma.join(conditions(filter, now), ' AND ')}) AS n`);
    const rows = await db.$queryRaw<{ id: string; n: bigint }[]>`${Prisma.join(each, ' UNION ALL ')}`;
    return new Map(rows.map((r) => [r.id, Number(r.n)]));
  }

  async like(db: Db, one: Likeness, most: number, now: Date): Promise<string[]> {
    const rows = await db.$queryRaw<{ id: string }[]>`
      SELECT l.id FROM listings l JOIN list_entries t ON t.id = l.type_id
      WHERE ${openSql(now)} AND l.purpose = ${one.purpose} AND l.city_id = ${one.cityId}::uuid AND l.id <> ${one.id}::uuid
        AND COALESCE(t.form, 'OTHER') = (SELECT COALESCE(s.form, 'OTHER') FROM list_entries s WHERE s.id = ${one.typeId}::uuid)
      ORDER BY (l.type_id = ${one.typeId}::uuid) DESC, l.low, abs(l.price - ${one.price ?? 0}::bigint), l.id DESC LIMIT ${most}`;
    return rows.map((r) => r.id);
  }
}

function conditions(f: PropertyFilter, now: Date): Sql[] {
  const all: Sql[] = [openSql(now), sql`l.purpose = ${f.purpose}`];
  const add = (value: unknown, condition: () => Sql) => {
    if (value !== undefined) all.push(condition());
  };
  add(f.cityId, () => sql`l.city_id = ${f.cityId}::uuid`);
  // An area that an owner wrote himself, by the same name, is the same area.
  add(f.areaId, () => sql`(l.area_id = ${f.areaId}::uuid OR lower(l.area_text) IN (SELECT lower(n) FROM list_entries a, unnest(ARRAY[a.name_en, a.name_hi, a.name_gu]) n WHERE a.id = ${f.areaId}::uuid))`);
  add(f.typeId, () => sql`l.type_id = ${f.typeId}::uuid`);
  add(f.min, () => sql`l.price >= ${f.min}::bigint`);
  add(f.max, () => sql`l.price <= ${f.max}::bigint`);
  add(f.bhk, () => (f.bhk === SEARCH_BHK.at(-1) ? sql`l.bhk >= ${f.bhk}` : sql`l.bhk = ${f.bhk}`));
  add(f.furnishing, () => sql`l.furnishing = ${f.furnishing}`);
  add(f.tenant, () => sql`${f.tenant} = ANY (l.tenants)`);
  add(f.possession, () => sql`l.possession = ${f.possession}`);
  add(f.zone, () => sql`l.zone = ${f.zone}`);
  if (f.road) all.push(sql`l.road`);
  if (f.q) {
    const q = has(f.q);
    all.push(sql`(l.area_text ILIKE ${q} OR EXISTS (SELECT 1 FROM list_entries e WHERE e.id IN (l.area_id, l.city_id, l.type_id) AND (e.name_en ILIKE ${q} OR e.name_hi ILIKE ${q} OR e.name_gu ILIKE ${q})))`);
  }
  return all;
}
