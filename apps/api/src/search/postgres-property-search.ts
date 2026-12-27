import { Injectable } from '@nestjs/common';
import { pincodeIn, SEARCH_BHK } from '@aangan/validation';
import { type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import type { Db } from '../database/database.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { networkSql, openSql } from '../listings/listing-life.js';
import { DEGREE_KM, lngKm, SQUARE } from '../listings/open-view.js';
import { placeWords } from '../listings/pincode.js';
import { type Likeness, type Near, type PropertyFilter, PropertySearch } from './property-search.js';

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
interface Order {
  by: (turned: boolean) => Sql;
  after: (p: Place, turned: boolean) => Sql;
}
const ORDERS: Record<Exclude<NonNullable<PropertyFilter['sort']>, 'NEAR'>, Order> = {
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

/**
 * Km from here to the middle of the square that a buyer sees on the map (open-view.ts), never to the real pin: also from the order and from
 * who is in and who is out nobody can work out the exact place.
 */
const away = (n: Near, l: Sql): Sql =>
  sql`sqrt(power((round(${l}.lat / ${SQUARE}::numeric) * ${SQUARE}::numeric - ${n.lat}::numeric)::float8 * ${DEGREE_KM}::float8, 2) + power((round(${l}.lng / ${SQUARE}::numeric) * ${SQUARE}::numeric - ${n.lng}::numeric)::float8 * ${lngKm(n.lat)}::float8, 2))`;
const nearest = (n: Near): Order => ({
  by: (turned) => (turned ? sql`${away(n, sql`l`)} DESC, l.id DESC` : sql`${away(n, sql`l`)} ASC, l.id ASC`),
  after: (p, turned) => {
    const it = sql`(SELECT ${away(n, sql`x`)} FROM listings x WHERE x.id = ${p.id}::uuid)`;
    return turned ? sql`(${away(n, sql`l`)}, l.id) < (${it}, ${p.id}::uuid)` : sql`(${away(n, sql`l`)}, l.id) > (${it}, ${p.id}::uuid)`;
  },
});
/** What was put into the network last stands first (its ids grow with the time). */
const offer = (l: Sql): Sql => sql`(SELECT o.id FROM network_offers o WHERE o.listing_id = ${l} AND o.ended_at IS NULL)`;
const NETWORK: Order = {
  by: (turned) => (turned ? sql`${offer(sql`l.id`)} ASC` : sql`${offer(sql`l.id`)} DESC`),
  after: (p, turned) => (turned ? sql`${offer(sql`l.id`)} > ${offer(sql`${p.id}::uuid`)}` : sql`${offer(sql`l.id`)} < ${offer(sql`${p.id}::uuid`)}`),
};
const orderOf = ({ sort = 'NEW', near, network }: PropertyFilter): Order => (network ? NETWORK : sort !== 'NEAR' ? ORDERS[sort] : near ? nearest(near) : ORDERS.NEW);

/** For LIKE: what the member typed, never a pattern of its own. */
const has = (q: string) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;

@Injectable()
export class PostgresPropertySearch extends PropertySearch {
  async find(db: Db, role: string | null, filter: PropertyFilter, page: ListQuery, now: Date): Promise<ListPage<{ id: string }>> {
    const where = Prisma.join(conditions(filter, now), ' AND ');
    const order = orderOf(filter);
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

  async countAny(db: Db, wanted: readonly PropertyFilter[], now: Date): Promise<number> {
    if (wanted.length === 0) return 0;
    const each = wanted.map((filter) => sql`(${Prisma.join(conditions(filter, now), ' AND ')})`);
    const [row] = await db.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM listings l WHERE ${Prisma.join(each, ' OR ')}`;
    return Number(row?.n ?? 0);
  }

  async first(db: Db, filter: PropertyFilter, most: number, now: Date): Promise<string[]> {
    const rows = await db.$queryRaw<{ id: string }[]>`SELECT l.id FROM listings l WHERE ${Prisma.join(conditions(filter, now), ' AND ')} ORDER BY ${orderOf(filter).by(false)} LIMIT ${most}`;
    return rows.map((r) => r.id);
  }

  async newest(db: Db, most: number, now: Date): Promise<string[]> {
    const rows = await db.$queryRaw<{ id: string }[]>`SELECT l.id FROM listings l WHERE ${openSql(now)} ORDER BY ${ORDERS.NEW.by(false)} LIMIT ${most}`;
    return rows.map((r) => r.id);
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
  const all: Sql[] = [f.network ? networkSql(now) : openSql(now)];
  const add = (value: unknown, condition: () => Sql) => {
    if (value !== undefined) all.push(condition());
  };
  add(f.purpose, () => sql`l.purpose = ${f.purpose}`);
  add(f.forms, () => sql`EXISTS (SELECT 1 FROM list_entries k WHERE k.id = l.type_id AND k.form = ANY(${[...(f.forms ?? [])]}::text[]))`);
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
  add(f.othersThan, () => sql`l.owner_id <> ${f.othersThan}::uuid`);
  add(f.since, () => sql`l.approved_at > ${f.since}`);
  if (f.placed) all.push(sql`l.lat IS NOT NULL AND l.lng IS NOT NULL`);
  if (f.near) {
    // The box is a little bigger than the circle, for the index; the circle decides.
    const [lat, lng] = [f.near.km / DEGREE_KM + SQUARE, f.near.km / lngKm(f.near.lat) + SQUARE];
    all.push(sql`l.lat BETWEEN ${f.near.lat - lat}::numeric AND ${f.near.lat + lat}::numeric AND l.lng BETWEEN ${f.near.lng - lng}::numeric AND ${f.near.lng + lng}::numeric AND ${away(f.near, sql`l`)} <= ${f.near.km}::float8`);
  }
  // Every word has to be there, somewhere: "Zanzarda, Junagadh", or the pincode of the address.
  for (const word of placeWords(f.q ?? '')) {
    const q = has(word);
    const code = pincodeIn(word);
    all.push(sql`(l.area_text ILIKE ${q} ${code ? sql`OR l.pincode = ${code}` : Prisma.empty} OR EXISTS (SELECT 1 FROM list_entries e WHERE e.id IN (l.area_id, l.city_id, l.type_id) AND (e.name_en ILIKE ${q} OR e.name_hi ILIKE ${q} OR e.name_gu ILIKE ${q})))`);
  }
  return all;
}
