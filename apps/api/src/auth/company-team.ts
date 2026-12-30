import { TEAM_ROLES, type TeamRole } from '@aangan/validation';
import { keyedHash } from '../common/crypto.js';
import type { Db } from '../database/database.service.js';
import type { AccountStatus } from '../generated/prisma/client.js';
import { accountView, type AccountView } from './account-state.js';

/** Somebody of the team of a builder's company (P2 "Team users"; Phase 6.4). OUT = he was in one, or his company cannot work now. */
export interface TeamPlace {
  role: TeamRole | 'OUT';
  company: string | null;
}
interface Dates {
  demoEndsAt: Date | null;
  demoStartedAt: Date | null;
  createdAt: Date;
}
interface Account extends Dates {
  id: string;
  role: string;
  status: AccountStatus;
}

/**
 * The state of an account and its place in a team. A team works as long as its owner's account does: his demo is their demo, and when it is
 * over, or he is suspended, nobody of the team gets anything. The database asks the same again (app_company_id()).
 */
export async function accountOf(db: Db, user: Account): Promise<AccountView & { team: TeamPlace | null; companyOwnerId?: string }> {
  const own = accountView(user.status, user.demoEndsAt, user.demoStartedAt ?? user.createdAt);
  if (user.role !== 'BUILDER') return { ...own, team: null };
  const place = await db.companyMember.findFirst({
    where: { userId: user.id },
    // The open one first.
    orderBy: [{ leftAt: { sort: 'desc', nulls: 'first' } }],
    select: { role: true, leftAt: true, company: { select: { name: true, owner: { select: { id: true, status: true, demoEndsAt: true, demoStartedAt: true, createdAt: true } } } } },
  });
  if (!place) return { ...own, team: null };
  const { owner, name } = place.company;
  const boss = accountView(owner.status, owner.demoEndsAt, owner.demoStartedAt ?? owner.createdAt);
  const role = TEAM_ROLES.find((r) => r === place.role);
  if (place.leftAt || !role || own.status !== 'ACTIVE' || (boss.status !== 'ACTIVE' && boss.status !== 'DEMO')) return { ...own, team: { role: 'OUT', company: null } };
  return { ...boss, team: { role, company: name }, companyOwnerId: owner.id };
}

export const teamEmailHash = (secret: string, emailNormalized: string) => keyedHash(secret, 'team-email', emailNormalized);
export const teamCodeHash = (secret: string, code: string) => keyedHash(secret, 'team-code', code);

const OPEN = { userId: null, leftAt: null, company: { owner: { status: { in: ['ACTIVE', 'DEMO'] as AccountStatus[] } } } };
const OFFER = { id: true, role: true, emailHash: true, companyId: true, company: { select: { name: true, ownerId: true } } } as const;

/** The invite of this code while it works; else null (never why). */
export function openTeamInvite(db: Db, secret: string, code: string) {
  return db.companyMember.findFirst({ where: { ...OPEN, codeHash: teamCodeHash(secret, code), codeUntil: { gt: new Date() } }, select: OFFER });
}

/** Open invites to this email, for somebody who was in a team before: he says yes on his own screen. */
export function teamInvitesTo(db: Db, secret: string, emailNormalized: string) {
  return db.companyMember.findMany({ where: { ...OPEN, emailHash: teamEmailHash(secret, emailNormalized), codeUntil: { gt: new Date() } }, orderBy: { id: 'desc' }, take: 5, select: OFFER });
}

/** He is in the team now, under the name of his own account. False = the invite was taken back or used in the same moment. */
export async function takePlace(db: Db, id: string, userId: string, name: string): Promise<boolean> {
  const { count } = await db.companyMember.updateMany({ where: { id, userId: null, leftAt: null }, data: { userId, name, joinedAt: new Date(), codeHash: null, codeUntil: null } });
  return count === 1;
}
