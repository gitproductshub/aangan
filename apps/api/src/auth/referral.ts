import type { Db } from '../database/database.service.js';

/** What a friend is worth (Common p3 "referral reward points"). Counted once he did something real (function `my_referrals`). */
export const FRIEND_POINTS = 100;

/** Somebody registered with the "Invite friends" link of a member. A code that nobody has, or whose account is not open, is left out. */
export async function friendCame(db: Db, code: string, newId: string, deviceHash: string): Promise<void> {
  const from = await db.user.findFirst({ where: { referralCode: code, isTest: false, status: { in: ['ACTIVE', 'DEMO'] } }, select: { id: true } });
  if (!from) return;
  const same = await db.device.findFirst({ where: { userId: from.id, fingerprintHash: deviceHash }, select: { id: true } });
  await db.referral.create({ data: { fromId: from.id, toId: newId, points: FRIEND_POINTS, sameDevice: same !== null } });
}
