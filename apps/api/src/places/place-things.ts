import { HttpStatus } from '@nestjs/common';
import { type InThree, LIMITS, type PaidPlace, PLACE_ROLES } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { PUBLIC_PROFILE } from '../broker/broker-cards.js';
import type { Db } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { upWhere } from '../listings/listing-life.js';
import { refusePayment } from '../payments/payment.errors.js';
import { publicShop } from '../vendor/shop-cards.js';

const NAMES = { nameEn: true, nameHi: true, nameGu: true } as const;
export const THING = { bhk: true, areaText: true, type: { select: NAMES }, area: { select: NAMES } } as const satisfies Prisma.ListingSelect;
type Named = { nameEn: string; nameHi: string | null; nameGu: string | null } | null;
export const same = (text: string): InThree => ({ en: text, hi: text, gu: text });
/** "3 BHK Flat, Zanzarda Road", in each language. */
export function propertyName(r: Prisma.ListingGetPayload<{ select: typeof THING }>): InThree {
  const of = (key: keyof NonNullable<Named>) => {
    const word = (e: Named) => e?.[key] ?? e?.nameEn;
    return [[r.bhk ? `${r.bhk} BHK` : '', word(r.type)].filter(Boolean).join(' '), word(r.area) ?? r.areaText].filter(Boolean).join(', ');
  };
  return { en: of('nameEn'), hi: of('nameHi'), gu: of('nameGu') };
}
const gone = () => refusePayment('PLACE_GONE', HttpStatus.CONFLICT);

/** On the start page now, paid for by members: never more than a few at a time. */
export const paidBanners = (now: Date) => ({ ask: 'YES', shown: true, deletedAt: null, paidUntil: { gt: now } }) as const satisfies Prisma.SiteBannerWhereInput;

/**
 * What a member can pay a place for, looked at again with every step before the money: it is his, it is open to everybody, and the place is free. The caller reads as
 * the system, so everything is asked with his id. Gives back what the bill calls it.
 */
export async function placeThing(db: Db, member: Pick<AuthMember, 'userId' | 'role' | 'status' | 'test'>, what: PaidPlace, ref: string): Promise<InThree> {
  if (!PLACE_ROLES[what].some((role) => role === member.role)) throw gone();
  // V3-11: in the demo it is only shown.
  if (member.status !== 'ACTIVE') throw refusePayment('PLACE_DEMO', HttpStatus.CONFLICT);
  const now = new Date();
  const ownerId = member.userId;
  switch (what) {
    case 'PROPERTY': {
      const row = await db.listing.findFirst({ where: { id: ref, ownerId, offWebsite: false, ...upWhere(now) }, select: THING });
      if (!row) throw gone();
      return propertyName(row);
    }
    case 'PROJECT': {
      const row = await db.project.findFirst({ where: { id: ref, status: 'LIVE', deletedAt: null, company: { ownerId } }, select: { name: true, company: { select: { name: true, sinceYear: true } } } });
      if (!row?.name) throw gone();
      // Visitors see its projects only with the page of the company.
      if (!row.company.name || !row.company.sinceYear) throw refusePayment('PLACE_PAGE', HttpStatus.CONFLICT);
      return same(row.name);
    }
    case 'SHOP': {
      const shop = ref === ownerId ? await publicShop(db, ownerId) : null;
      if (!shop) throw refusePayment('PLACE_PAGE', HttpStatus.CONFLICT);
      return same(shop.name);
    }
    case 'BROKER': {
      const [row] = ref === ownerId ? await db.$queryRaw<{ name: string }[]>`SELECT u.full_name AS name FROM broker_profiles p JOIN users u ON u.id = p.user_id WHERE p.user_id = ${ownerId}::uuid AND ${PUBLIC_PROFILE}` : [];
      if (!row) throw refusePayment('PLACE_PAGE', HttpStatus.CONFLICT);
      return same(row.name);
    }
    case 'BANNER': {
      const row = await db.siteBanner.findFirst({ where: { id: ref, ownerId, ask: 'YES', shown: true, deletedAt: null }, select: { title: true } });
      if (!row) throw gone();
      if ((await db.siteBanner.count({ where: { ...paidBanners(now), isTest: member.test !== null, id: { not: ref } } })) >= LIMITS.paidBanners) throw refusePayment('PLACE_FULL', HttpStatus.CONFLICT);
      return same(row.title);
    }
    case 'EVENT': {
      const row = await db.siteEvent.findFirst({ where: { id: ref, ownerId, ask: 'YES', shown: true, deletedAt: null, endsAt: { gt: now } }, select: { titleEn: true, titleHi: true, titleGu: true, paidUntil: true } });
      if (!row) throw gone();
      if (row.paidUntil && row.paidUntil > now) throw refusePayment('PLACE_THERE', HttpStatus.CONFLICT);
      return { en: row.titleEn, hi: row.titleHi, gu: row.titleGu };
    }
  }
}
