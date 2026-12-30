import { decryptText, keyedHash } from '../common/crypto.js';
import { normalizeEmail } from '../common/email.js';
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

/** How many email changes of one account are looked at (limits: a member changes it a few times at most). */
const MAX_CHANGES = 100;

/**
 * The old emails still reserved for an account, newest change first (Super Admin only: the audit log is his to read). The
 * reservation is only a hash; the readable address comes from the encrypted note of the change that retired it.
 */
export async function oldEmailsOf(db: Db, secret: string, userId: string): Promise<{ changeId: string; email: string; emailHash: string; changedAt: Date }[]> {
  const reserved = await db.retiredEmail.findMany({ where: { userId }, select: { emailHash: true }, take: MAX_CHANGES });
  if (reserved.length === 0) return [];
  const left = new Set(reserved.map((r) => r.emailHash));
  const changes = await db.auditLog.findMany({
    where: { entityType: 'user', entityId: userId, action: { in: ['account.email_change', 'member.email_back', 'member.edit'] } },
    orderBy: { id: 'desc' },
    take: MAX_CHANGES,
    select: { id: true, createdAt: true, details: true },
  });
  return changes.flatMap((change) => {
    const sealed = (change.details as { oldEmailEncrypted?: unknown } | null)?.oldEmailEncrypted;
    const email = typeof sealed === 'string' ? decryptText(secret, 'audit-email', sealed) : null;
    const emailHash = email ? retiredEmailHash(secret, normalizeEmail(email)) : '';
    // An email that was changed away from twice is shown once.
    return email && left.delete(emailHash) ? [{ changeId: change.id, email, emailHash, changedAt: change.createdAt }] : [];
  });
}
