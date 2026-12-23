import { randomInt } from 'node:crypto';
import { INVITE_LETTERS, LIMITS } from '@aangan/validation';
import type { Db } from '../database/database.service.js';
import type { DemoRole } from './demo-setting.service.js';

/** What an invite gives (P1 Demo "Demo Invite Link / Code"): a demo of so many days for one role. */
export interface InviteOffer {
  role: DemoRole;
  days: number;
}

export function newInviteCode(): string {
  return Array.from({ length: LIMITS.inviteCode }, () => INVITE_LETTERS[randomInt(INVITE_LETTERS.length)]).join('');
}

/** The invite of this code while it works: not ended, not over, not used up. Else null (never why). */
export async function openInvite(db: Db, code: string): Promise<(InviteOffer & { id: string }) | null> {
  const invite = await db.demoInvite.findUnique({ where: { code } });
  if (!invite || invite.endedAt || invite.expiresAt.getTime() <= Date.now() || invite.uses >= invite.maxUses) return null;
  return { id: invite.id, role: invite.role as DemoRole, days: invite.days };
}

/** Counts one use, only while the invite still works: two people at the same moment never both get the last one. */
export async function takeInvite(db: Db, id: string): Promise<boolean> {
  const taken = await db.$executeRaw`
    UPDATE demo_invites SET uses = uses + 1
    WHERE id = ${id}::uuid AND ended_at IS NULL AND expires_at > now() AND uses < max_uses`;
  return taken === 1;
}
