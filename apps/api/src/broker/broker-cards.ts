import type { Db } from '../database/database.service.js';
import { fileLink } from '../files/file-links.js';
import { Prisma } from '../generated/prisma/client.js';
import { type Names, names } from '../listings/listing-view.js';

/**
 * A broker as everybody sees him (P4 Profile, V3-6; Phase 5.1): on the website and where an owner chooses one. Written field by field: never a
 * number, an email or an id of his account.
 */
export interface BrokerCard {
  name: string;
  city: string | null;
  office: string | null;
  /** He does this work for so many years. */
  years: number | null;
  /** His picture, small: a link that works for an hour or two. */
  photo: string | null;
  /** "Itni property biki": sold or rented out through him. */
  sold: number;
  areas: Names[];
}

/** Can work now, `users u`: the account is open, the demo is not over, and no report "it is fake" about it was right (V4-8). */
const openMember = (...roles: ('BROKER' | 'BUILDER' | 'DEVELOPER' | 'VENDOR')[]) => Prisma.sql`u.role = ANY(${roles}::account_role[]) AND NOT u.is_house AND (u.status = 'ACTIVE' OR (u.status = 'DEMO' AND (u.demo_ends_at IS NULL OR u.demo_ends_at > now())))
  AND NOT EXISTS (SELECT 1 FROM listing_reports r JOIN listings l ON l.id = r.listing_id WHERE l.owner_id = u.id AND r.reason = 'FAKE' AND r.outcome = 'DOWN')`;
export const OPEN_BROKER = openMember('BROKER');
/** Who has a company: a builder, and a developer (Phase 7.1). */
export const OPEN_COMPANY = openMember('BUILDER', 'DEVELOPER');
export const OPEN_VENDOR = openMember('VENDOR');
/** `broker_profiles p`: he said enough about himself to be shown to everybody. */
export const PUBLIC_PROFILE = Prisma.sql`p.office IS NOT NULL AND p.since_year IS NOT NULL`;

export const yearsSince = (year: number, now = new Date()): number => Math.max(0, now.getFullYear() - year);
export const sinceYearOf = (years: number, now = new Date()): number => now.getFullYear() - years;

const NAMES = { nameEn: true, nameHi: true, nameGu: true } as const;
/** The city of an account is typed: it is one of the list when it has its name in any of the three languages. */
export const isIn = (typed: string | null, { en, hi, gu }: Names): boolean => [en, hi, gu].some((n) => n?.trim().toLowerCase() === typed?.trim().toLowerCase());

/** The cards of these accounts, by account id. The caller decides who may be shown; three questions to the database, however many they are. */
export async function brokerCards(db: Db, secret: string, userIds: string[]): Promise<Map<string, BrokerCard>> {
  if (userIds.length === 0) return new Map();
  const users = await db.user.findMany({
    where: { id: { in: userIds }, role: 'BROKER' },
    select: { id: true, fullName: true, city: true, brokerProfile: { select: { office: true, sinceYear: true, photoId: true } } },
  });
  const areas = await db.brokerArea.findMany({ where: { profile: { userId: { in: userIds } }, area: { hiddenAt: null } }, orderBy: { areaId: 'asc' }, select: { profile: { select: { userId: true } }, area: { select: { ...NAMES, parent: { select: NAMES } } } } });
  const sold = await db.$queryRaw<{ user_id: string; n: bigint }[]>`SELECT user_id, n FROM broker_sold(${userIds}::uuid[])`;
  return new Map(
    users.map(({ id, fullName, city, brokerProfile: own }) => [
      id,
      {
        name: fullName,
        city,
        office: own?.office ?? null,
        years: own?.sinceYear ? yearsSince(own.sinceYear) : null,
        photo: own?.photoId ? fileLink(secret, own.photoId, 'small') : null,
        sold: Number(sold.find((s) => s.user_id === id)?.n ?? 0),
        // He moved to another city: the areas of the old one say nothing any more.
        areas: areas.filter((a) => a.profile.userId === id && a.area.parent && isIn(city, names(a.area.parent))).map((a) => names(a.area)),
      },
    ]),
  );
}
