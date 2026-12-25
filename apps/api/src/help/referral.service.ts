import { Injectable } from '@nestjs/common';
import { actorOf } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { newInviteCode } from '../auth/demo-invite.js';
import { FRIEND_POINTS } from '../auth/referral.js';
import { DatabaseService } from '../database/database.service.js';
import { mayAdd } from '../listings/listing-refusal.js';

export interface MyReferrals {
  code: string;
  /** What one friend is worth. */
  each: number;
  /** Friends who registered with the link; of these, so many did nothing real yet. */
  joined: number;
  waiting: number;
  points: number;
}

/** "Invite friends" (Common p3; Phase 3.8): the member's own link, and what it brought. Never who the friends are. */
@Injectable()
export class ReferralService {
  constructor(private readonly database: DatabaseService) {}

  async mine(member: AuthMember): Promise<MyReferrals> {
    mayAdd(member);
    return this.database.run(actorOf(member), async (db) => {
      const own = { id: member.userId };
      // The code is made on the first look; two looks at the same moment keep the first one.
      await db.user.updateMany({ where: { ...own, referralCode: null }, data: { referralCode: newInviteCode() } });
      const { referralCode } = await db.user.findUniqueOrThrow({ where: own, select: { referralCode: true } });
      const [n] = await db.$queryRaw<{ joined: bigint; waiting: bigint; points: bigint }[]>`SELECT * FROM my_referrals()`;
      return { code: referralCode ?? '', each: FRIEND_POINTS, joined: Number(n?.joined ?? 0), waiting: Number(n?.waiting ?? 0), points: Number(n?.points ?? 0) };
    });
  }
}
