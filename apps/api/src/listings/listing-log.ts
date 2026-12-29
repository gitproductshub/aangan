import { type AuditAction, writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import type { Db } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';

/** What the change log calls a property by. */
export const TITLE = { bhk: true, areaText: true, type: { select: { nameEn: true } }, area: { select: { nameEn: true } } } as const satisfies Prisma.ListingSelect;
type Titled = Prisma.ListingGetPayload<{ select: typeof TITLE }>;

/** "3 BHK Flat, Zanzarda Road": how the change log names a property. */
export const titleOf = (r: Titled): string => [[r.bhk ? `${r.bhk} BHK` : '', r.type?.nameEn ?? ''].filter(Boolean).join(' '), r.area?.nameEn ?? r.areaText].filter(Boolean).join(', ');

/** Aangan did something with a property: the owner is who it is about, the property stands in the details. */
export function aanganLog(db: Db, by: AuthMember, action: AuditAction, ownerId: string, listing: Titled & { id: string }, reason: string | null, more: Prisma.InputJsonObject = {}): Promise<void> {
  return writeAudit(db, { actorUserId: by.userId, actorRole: by.role, action, entityType: 'user', entityId: ownerId, details: { listingId: listing.id, property: titleOf(listing), ...more, ...(reason ? { reason } : {}) } });
}
