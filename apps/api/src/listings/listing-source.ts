import type { ListingFields } from '@aangan/validation';
import type { AuthMember } from '../auth/auth.service.js';
import { encryptText } from '../common/crypto.js';
import type { Db } from '../database/database.service.js';

/**
 * Whose property a broker put in (P4; Phase 5.2). Name and number of an owner are only for this broker (V3-9): they stand encrypted in a table of
 * their own that the database shows to nobody else, and only MY_LINE / MY_FULL (listing-view.ts) ask for it.
 */
type Said = Partial<Pick<ListingFields, 'whose' | 'ownerName' | 'ownerPhone'>>;

export async function startSource(db: Db, member: AuthMember, listingId: string): Promise<void> {
  await db.listingOwner.create({ data: { listingId, brokerId: member.userId } });
}

export async function saveSource(db: Db, secret: string, listingId: string, { whose, ownerName, ownerPhone }: Said): Promise<void> {
  const seal = (text: string | null) => (text ? encryptText(secret, 'listing-owner', text) : null);
  const data = {
    ...(whose === undefined ? {} : { whose }),
    ...(ownerName === undefined ? {} : { nameEncrypted: seal(ownerName) }),
    ...(ownerPhone === undefined ? {} : { phoneEncrypted: seal(ownerPhone) }),
    // His own: there is no other owner to remember.
    ...(whose === 'MINE' ? { nameEncrypted: null, phoneEncrypted: null } : {}),
  };
  if (Object.keys(data).length > 0) await db.listingOwner.update({ where: { listingId }, data });
}

/** The next flat of the same owner. */
export async function copySource(db: Db, member: AuthMember, from: string, listingId: string): Promise<void> {
  const source = await db.listingOwner.findUnique({ where: { listingId: from }, select: { whose: true, nameEncrypted: true, phoneEncrypted: true } });
  if (source) await db.listingOwner.create({ data: { listingId, brokerId: member.userId, ...source } });
}
