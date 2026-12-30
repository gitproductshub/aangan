import { HttpStatus } from '@nestjs/common';
import type { Db } from '../database/database.service.js';
import { AuthError } from './auth.errors.js';
import { retiredEmailOwner } from './retired-email.js';

/**
 * One email / number = one account (V5-20), for a registration and for a member Super Admin adds or changes. `hold`: whoever makes an account now
 * waits for the other one with the same email or number, so the check cannot be raced. `but`: the account that is changed itself.
 */
export async function assertFree(db: Db, emailNormalized: string | null, phoneHash: string | null, retiredHash: string | null, hold = false, but?: string): Promise<void> {
  if (hold && emailNormalized) await lock(db, `register-email:${emailNormalized}`);
  if (hold && phoneHash) await lock(db, `register-phone:${phoneHash}`);
  const other = (row: { id: string } | null) => row !== null && row.id !== but;
  if (emailNormalized && other(await db.user.findUnique({ where: { emailNormalized }, select: { id: true } }))) throw new AuthError('EMAIL_TAKEN', HttpStatus.CONFLICT);
  // An email some account changed away from stays reserved for it (owner rule 19 Dec). At a registration told only after the email was proven, so it leaks nothing.
  const reserved = retiredHash ? await retiredEmailOwner(db, retiredHash) : null;
  if (reserved !== null && reserved !== but) throw new AuthError('EMAIL_RESERVED', HttpStatus.CONFLICT);
  if (phoneHash && other(await db.user.findUnique({ where: { phoneHash }, select: { id: true } }))) throw new AuthError('PHONE_TAKEN', HttpStatus.CONFLICT);
}

/** Why a business member's demo does not start by itself (V5-21 "shak wala account"); shown to Super Admin. */
export type DemoUsed = 'PHONE_USED_DEMO' | 'EMAIL_USED_DEMO' | 'DEVICE_USED_DEMO';

/** What of this person had a free demo before. */
export async function usedDemo(db: Db, { phoneHash, emailHash, deviceHash }: { phoneHash: string; emailHash: string; deviceHash?: string }): Promise<DemoUsed[]> {
  const used = await db.demoGrant.findMany({
    where: { OR: [{ phoneHash }, { emailHash }, ...(deviceHash ? [{ deviceHash }] : [])] },
    select: { phoneHash: true, emailHash: true, deviceHash: true },
    take: 20,
  });
  return [
    ...(used.some((g) => g.phoneHash === phoneHash) ? ['PHONE_USED_DEMO' as const] : []),
    ...(used.some((g) => g.emailHash === emailHash) ? ['EMAIL_USED_DEMO' as const] : []),
    ...(deviceHash && used.some((g) => g.deviceHash === deviceHash) ? ['DEVICE_USED_DEMO' as const] : []),
  ];
}

async function lock(db: Db, key: string): Promise<void> {
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}
