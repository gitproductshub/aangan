import { keyedHash } from '../common/crypto.js';
import type { Db } from '../database/database.service.js';

/**
 * Reserved old emails (owner rule 19 Dec 2026). When an account changes its email, the old one stays reserved for that
 * account for ever: no new account can register with it and no other member can change to it. The same account may take
 * it back. Only Super Admin frees it (Part 2). Only a keyed hash of the normalised email is stored.
 */
export function retiredEmailHash(secret: string, emailNormalized: string): string {
  return keyedHash(secret, 'retired-email', emailNormalized);
}

/** The account that reserved this email, or null. Run as the system (it looks at every account's rows). */
export async function retiredEmailOwner(db: Db, emailHash: string): Promise<string | null> {
  const row = await db.retiredEmail.findUnique({ where: { emailHash }, select: { userId: true } });
  return row?.userId ?? null;
}
