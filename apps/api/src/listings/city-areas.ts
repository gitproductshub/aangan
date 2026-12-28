import type { Db } from '../database/database.service.js';

const NAME = { id: true, nameEn: true, nameHi: true, nameGu: true } as const;
/** A list for a form is short. */
const MOST_CHOICES = 500;

/** The city of an account is typed, so it is found in Super Admin's list by its name in any of the three languages. */
async function cityEntry(db: Db, typed: string | null) {
  const known = typed?.trim();
  if (!known) return null;
  const like = { equals: known, mode: 'insensitive' } as const;
  return db.listEntry.findFirst({ where: { kind: 'CITY', hiddenAt: null, OR: [{ nameEn: like }, { nameHi: like }, { nameGu: like }] }, select: NAME });
}

/** The areas of his city, to choose from. */
export async function areasOfCity(db: Db, typed: string | null) {
  const place = await cityEntry(db, typed);
  return place ? db.listEntry.findMany({ where: { kind: 'AREA', parentId: place.id, hiddenAt: null }, orderBy: { nameEn: 'asc' }, take: MOST_CHOICES, select: NAME }) : [];
}
