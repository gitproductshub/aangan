import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { TEAM, TEAM_ROLES, type TeamRole } from '@aangan/validation';
import { actorOf } from '../admin/members.service.js';
import { writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { takePlace, teamCodeHash, teamEmailHash, teamInvitesTo } from '../auth/company-team.js';
import { newInviteCode } from '../auth/demo-invite.js';
import { websiteOrigin } from '../auth/lock-link.js';
import { decryptText, encryptText } from '../common/crypto.js';
import { cleanEmail, isDisposableEmail, normalizeEmail } from '../common/email.js';
import { emptyPage, type ListPage, type ListQuery, readListPage } from '../common/list-page.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { mayAdd, refuse } from '../listings/listing-refusal.js';
import { LiveEvents } from '../live/live-events.js';
import { MessagingService } from '../messaging/messaging.service.js';
import { MyPlanService } from '../plans/my-plan.service.js';
import { companyOf, type InCompany, projectCompany } from '../projects/project-company.js';

/** IN = works with us; INVITED = the email is out; LATE = its link does not work any more. */
type TeamState = 'IN' | 'INVITED' | 'LATE';
export interface TeamLine {
  id: string;
  name: string;
  email: string;
  role: TeamRole;
  state: TeamState;
  /** Since when he is in the team, or when the invite went out. */
  since: string;
  /** The one who asks may change it: the owner everybody, a manager only Sales. */
  change: boolean;
  /** It is his own line. */
  me: boolean;
}
export interface TeamOffer {
  id: string;
  company: string | null;
  role: TeamRole;
}
export interface NewTeamMember {
  name: string;
  email: string;
  role: TeamRole;
}
const DAY = 86_400_000;
const roleOf = (role: string): TeamRole => TEAM_ROLES.find((r) => r === role) ?? 'SALES';

/**
 * The team of a builder's company (P2 "Team users": Owner everything, Manager projects and team, Sales only what is given to him; V5-23 "each
 * has his own account"; Phase 6.4). The owner writes an email; who gets it makes his own account with it. Whether that email has an account
 * already is told to nobody. Out of the team = nothing of the company from the next request on; what he did stays with the company.
 */
@Injectable()
export class TeamService {
  private readonly logger = new Logger(TeamService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly messaging: MessagingService,
    private readonly live: LiveEvents,
    private readonly plan: MyPlanService,
  ) {}

  list(member: AuthMember, query: ListQuery): Promise<ListPage<TeamLine>> {
    return this.database.run(actorOf(member), async (db) => {
      // A builder who has not begun yet: an empty list, not an error.
      if (!(await companyOf(db))) return emptyPage<TeamLine>();
      const own = await projectCompany(db);
      const where = { companyId: own.id, leftAt: null };
      const page = await readListPage(
        member.role,
        query,
        'asc',
        (args) => db.companyMember.findMany({ ...args, where: { AND: [where, args.where] }, select: { id: true, name: true, emailEncrypted: true, role: true, joinedAt: true, codeUntil: true, updatedAt: true, userId: true } }),
        () => db.companyMember.count({ where }),
      );
      // The name of his own account is his own (row-level security shows it to nobody else): the team sees the name of its list.
      return {
        ...page,
        items: page.items.map((m) => ({
          id: m.id,
          name: m.name,
          email: decryptText(this.config.hashSecret, 'team-email', m.emailEncrypted) ?? '',
          role: roleOf(m.role),
          state: m.joinedAt ? ('IN' as const) : m.codeUntil && m.codeUntil > new Date() ? ('INVITED' as const) : ('LATE' as const),
          since: (m.joinedAt ?? m.updatedAt).toISOString(),
          change: own.role === 'OWNER' || m.role === 'SALES',
          me: m.userId === member.userId,
        })),
      };
    });
  }

  /** `sent` false = the email did not go: "Send again" tries once more. */
  async add(member: AuthMember, { name, email: given, role }: NewTeamMember): Promise<{ sent: boolean }> {
    mayAdd(member);
    if (isDisposableEmail(given)) throw refuse('TEAM_EMAIL', HttpStatus.CONFLICT);
    const email = cleanEmail(given);
    const normalized = normalizeEmail(email);
    if (normalized === normalizeEmail(member.email)) throw refuse('TEAM_THERE', HttpStatus.CONFLICT);
    const { hashSecret } = this.config;
    const code = newInviteCode();
    const { team: most = null } = await this.plan.limits(member);
    const company = await this.database.run(actorOf(member), async (db) => {
      const own = await this.mayWrite(db, role);
      const { name: company } = await this.held(db, own.id);
      const emailHash = teamEmailHash(hashSecret, normalized);
      if ((await db.companyMember.count({ where: { companyId: own.id, emailHash, leftAt: null } })) > 0) throw refuse('TEAM_THERE', HttpStatus.CONFLICT);
      const there = await db.companyMember.count({ where: { companyId: own.id, leftAt: null } });
      if (most !== null && there >= most) throw refuse('TEAM_PLAN_FULL', HttpStatus.CONFLICT);
      if (there >= TEAM.most) throw refuse('TEAM_FULL', HttpStatus.CONFLICT);
      if ((await db.companyMember.count({ where: { companyId: own.id, createdAt: { gt: new Date(Date.now() - DAY) } } })) >= TEAM.day) throw refuse('TEAM_DAY_FULL', HttpStatus.TOO_MANY_REQUESTS);
      const { id } = await db.companyMember.create({
        data: { companyId: own.id, name, role, emailHash, emailEncrypted: encryptText(hashSecret, 'team-email', email), ...this.fresh(code) },
        select: { id: true },
      });
      await this.write(db, member, 'company.invite', own.id, { entry: id, to: role });
      return company;
    });
    return { sent: await this.send(member, email, code, company, role) };
  }

  /** The invite once more, with a new link; the one before stops working. */
  async again(member: AuthMember, id: string): Promise<{ sent: boolean }> {
    mayAdd(member);
    const code = newInviteCode();
    const { email, company, role } = await this.database.run(actorOf(member), async (db) => {
      const { own, place } = await this.place(db, id);
      // One email a minute, however often it is pressed.
      const { count } = await db.companyMember.updateMany({ where: { id, userId: null, leftAt: null, updatedAt: { lt: new Date(Date.now() - 60_000) } }, data: this.fresh(code) });
      if (count === 0) throw refuse(place.userId ? 'TEAM_CHANGED' : 'TEAM_SOON', HttpStatus.CONFLICT);
      const { name } = await db.company.findUniqueOrThrow({ where: { id: own.id }, select: { name: true } });
      return { email: decryptText(this.config.hashSecret, 'team-email', place.emailEncrypted) ?? '', company: name, role: roleOf(place.role) };
    });
    return { sent: await this.send(member, email, code, company, role) };
  }

  /** Only the owner: a manager does not make managers. */
  async changeRole(member: AuthMember, id: string, role: TeamRole): Promise<void> {
    mayAdd(member);
    const userId = await this.database.run(actorOf(member), async (db) => {
      const { own, place } = await this.place(db, id);
      if (own.role !== 'OWNER') throw refuse('COMPANY_ROLE', HttpStatus.FORBIDDEN);
      if (place.role === role) return null;
      await db.companyMember.update({ where: { id }, data: { role } });
      await this.write(db, member, 'company.role', own.id, { entry: id, from: place.role, to: role });
      return place.userId;
    });
    if (userId) this.live.tell(userId, 'account');
  }

  /** Out of the team, or the invite taken back. Also possible when the demo of the company is over: nobody has to keep somebody in. */
  async remove(member: AuthMember, id: string): Promise<void> {
    const userId = await this.database.run(actorOf(member), async (db) => {
      const { own, place } = await this.place(db, id);
      await db.companyMember.update({ where: { id }, data: { leftAt: new Date(), codeHash: null, codeUntil: null } });
      await this.write(db, member, 'company.remove', own.id, { entry: id, from: place.role });
      return place.userId;
    });
    if (userId) this.live.tell(userId, 'account');
  }

  /** For somebody who is in no team now: the invites that wait for him. */
  offers(member: AuthMember): Promise<TeamOffer[]> {
    return this.database.run({ kind: 'system', reason: 'invites into a team' }, async (db) => {
      const { emailNormalized } = await db.user.findUniqueOrThrow({ where: { id: member.userId }, select: { emailNormalized: true } });
      return (await teamInvitesTo(db, this.config.hashSecret, emailNormalized)).map((i) => ({ id: i.id, company: i.company.name, role: roleOf(i.role) }));
    });
  }

  async join(member: AuthMember, id: string): Promise<void> {
    const invite = await this.database.run({ kind: 'system', reason: 'yes to an invite into a team' }, async (db) => {
      const { emailNormalized } = await db.user.findUniqueOrThrow({ where: { id: member.userId }, select: { emailNormalized: true } });
      const found = (await teamInvitesTo(db, this.config.hashSecret, emailNormalized)).find((i) => i.id === id);
      if (!found || !(await takePlace(db, id, member.userId, member.fullName))) throw refuse('TEAM_CHANGED', HttpStatus.CONFLICT);
      await writeAudit(db, { actorUserId: member.userId, actorRole: member.role, action: 'company.join', entityType: 'company', entityId: found.companyId, details: { to: found.role } });
      return found;
    });
    for (const id of [member.userId, invite.company.ownerId]) this.live.tell(id, 'account');
  }

  private fresh(code: string) {
    return { codeHash: teamCodeHash(this.config.hashSecret, code), codeUntil: new Date(Date.now() + TEAM.inviteDays * DAY), updatedAt: new Date() };
  }

  private async mayWrite(db: Db, role: string): Promise<InCompany> {
    const own = await projectCompany(db).catch(() => {
      throw refuse('COMPANY_FIRST', HttpStatus.CONFLICT);
    });
    if (own.role === 'MANAGER' && role !== 'SALES') throw refuse('COMPANY_ROLE', HttpStatus.FORBIDDEN);
    return own;
  }

  /** One change of the numbers at a time: two adding at the same moment never pass the limits. */
  private async held(db: Db, id: string): Promise<{ name: string | null }> {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`team:${id}`}, 0))`;
    const own = await db.company.findUnique({ where: { id }, select: { name: true } });
    if (!own?.name) throw refuse('COMPANY_FIRST', HttpStatus.CONFLICT);
    return own;
  }

  private async place(db: Db, id: string) {
    const own = await projectCompany(db);
    const place = await db.companyMember.findFirst({ where: { id, companyId: own.id, leftAt: null }, select: { role: true, userId: true, emailEncrypted: true } });
    if (!place) throw refuse('TEAM_CHANGED', HttpStatus.CONFLICT);
    if (own.role === 'MANAGER' && place.role !== 'SALES') throw refuse('COMPANY_ROLE', HttpStatus.FORBIDDEN);
    return { own, place };
  }

  private write(db: Db, member: AuthMember, action: 'company.invite' | 'company.role' | 'company.remove', companyId: string, details: Record<string, string>) {
    return writeAudit(db, { actorUserId: member.userId, actorRole: member.role, action, entityType: 'company', entityId: companyId, details });
  }

  /** A test account sends no email to anybody. */
  private async send(member: AuthMember, to: string, code: string, company: string | null, role: TeamRole): Promise<boolean> {
    if (member.test) return false;
    try {
      await this.messaging.sendTeamInvite(to, { company: company ?? '', role, url: `${websiteOrigin(this.config)}/invite?code=${code}` });
      return true;
    } catch {
      this.logger.warn('An invite into a team could not be sent');
      return false;
    }
  }
}
