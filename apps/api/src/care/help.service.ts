import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { actorOf, MEMBER_ROLES, memberEntry, refuse } from '../admin/members.service.js';
import { type AuditAction, writeAudit } from '../audit/audit.js';
import type { AuthMember } from '../auth/auth.service.js';
import { DemoSettingService } from '../auth/demo-setting.service.js';
import { HoldsService } from '../auth/holds.service.js';
import { keyedHash } from '../common/crypto.js';
import type { Locale } from '../common/locale.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { AccountStatus, Prisma } from '../generated/prisma/client.js';
import { LiveEvents } from '../live/live-events.js';
import { type CodeStanding, OtpService } from '../otp/otp.service.js';

/** ADMIN = it would fit, but this one only Super Admin decides. */
type Step = 'YES' | 'ADMIN' | null;
/** What this staff member may do for this member just now; the buttons of his page. */
export interface CareHelp extends CareSteps {
  /** He may log in with a code by email: how his last one stands. */
  code: CodeStanding | null;
}
interface CareSteps {
  logOut: boolean;
  /** He logs in with Google. */
  google: boolean;
  open: Step;
  /** GIVEN = he got his once already. */
  freeDays: 'YES' | 'GIVEN' | null;
  suspend: boolean;
  openAgain: Step;
  look: boolean;
}
interface Account {
  id: string;
  status: string;
  rejectedAt: Date | null;
  reviewFlags: string[];
  heldByStaff: boolean;
  googleSubjectHash: string | null;
  demoEndsAt: Date | null;
}

/** Every other account is told at the login why it is not open. */
const LOGS_IN = ['PENDING', 'DEMO', 'ACTIVE', 'DEMO_EXPIRED'];

/** The buttons, from his rights and the state of the account. Every step asks again, here and in the database. */
export async function helpFor(db: Db, by: AuthMember, m: Account): Promise<(CareSteps & { code: 'ASK' | null }) | null> {
  if (by.role !== 'STAFF') return null;
  const may = (right: string) => by.rights.includes(right) && m.status !== 'CLOSED';
  const demo = may('members.demo') && m.demoEndsAt !== null && (m.status === 'DEMO' || m.status === 'DEMO_EXPIRED');
  const gift = demo && (await db.demoGift.count({ where: { OR: [{ userId: m.id }, { user: { mergedIntoId: m.id } }] } })) > 0;
  return {
    logOut: may('members.login'),
    google: may('members.login') && m.googleSubjectHash !== null,
    open: may('members.activate') && m.status === 'PENDING' ? (m.rejectedAt || m.reviewFlags.length > 0 ? 'ADMIN' : 'YES') : null,
    freeDays: demo ? (gift ? 'GIVEN' : 'YES') : null,
    suspend: may('members.suspend') && ['PENDING', 'DEMO', 'ACTIVE', 'DEMO_EXPIRED'].includes(m.status),
    openAgain: may('members.suspend') && m.status === 'SUSPENDED' ? (m.heldByStaff ? 'YES' : 'ADMIN') : null,
    look: may('members.view_as'),
    code: may('members.login') && LOGS_IN.includes(m.status) ? 'ASK' : null,
  };
}

/**
 * What staff may do for one member (P7 "Member"; Phase 9.6), each with a reason in the change log. The limits (7 days, once, never one that Super Admin
 * suspended) stand in the database, in the function of each step; staff have no way to change an account beside them.
 */
@Injectable()
export class HelpService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly demo: DemoSettingService,
    private readonly holds: HoldsService,
    private readonly live: LiveEvents,
    private readonly otp: OtpService,
  ) {}

  /** A login code once more, to the email of the account, with the same limits as when he asks himself. The staff member never sees the code. */
  async sendCode(by: AuthMember, id: string, locale: Locale, reason: string): Promise<void> {
    const member = await this.database.run(actorOf(by), (db) => db.user.findFirst({ where: { id, isHouse: false, role: { in: [...MEMBER_ROLES] }, status: { in: LOGS_IN as AccountStatus[] } }, select: { email: true } }));
    if (!member) throw refuse('MEMBER_STATE_CHANGED', HttpStatus.CONFLICT);
    await this.otp.sendEmail({ email: member.email, purpose: 'LOGIN', locale });
    await this.database.run(actorOf(by), (db) => writeAudit(db, memberEntry(by, 'member.code_sent', id, { reason })));
    this.live.tell(by.userId, 'approvals');
  }

  logOut(by: AuthMember, id: string, reason: string): Promise<void> {
    return this.step(by, id, 'member.logout', reason, async (db) => {
      const [row] = await db.$queryRaw<{ n: number | null }[]>`SELECT app_help_log_out(${id}::uuid) AS n`;
      return typeof row?.n === 'number' ? { devices: 'all' } : null;
    });
  }

  googleOff(by: AuthMember, id: string, reason: string): Promise<void> {
    return this.step(by, id, 'member.google_off', reason, async (db) => {
      const [row] = await db.$queryRaw<{ done: boolean }[]>`SELECT app_help_google_off(${id}::uuid) AS done`;
      return row?.done ? {} : null;
    });
  }

  /** "Make Active": with the demo of his role, like Super Admin's "Approve"; a customer has no demo and is simply open. */
  async open(by: AuthMember, id: string, reason: string): Promise<void> {
    const setting = await this.demo.current();
    await this.step(by, id, 'member.approve', reason, async (db) => {
      const user = await db.user.findFirst({ where: { id }, select: { role: true, emailNormalized: true } });
      if (!user) return null;
      const days = DemoSettingService.daysFor(setting, user.role);
      const email = keyedHash(this.config.hashSecret, 'demo-email', user.emailNormalized);
      const [row] = await db.$queryRaw<{ days: number }[]>`SELECT demo_days AS days FROM app_help_open(${id}::uuid, ${days}::int, ${email})`;
      return row ? (row.days ? { as: 'demo', days: row.days } : { as: 'active' }) : null;
    });
  }

  freeDays(by: AuthMember, id: string, days: number, reason: string): Promise<void> {
    return this.step(by, id, 'member.free_days', reason, async (db) => {
      const [row] = await db.$queryRaw<{ until: Date | null }[]>`SELECT app_help_free_days(${id}::uuid, ${days}::int) AS until`;
      return row?.until ? { days } : null;
    });
  }

  suspend(by: AuthMember, id: string, days: number, reason: string): Promise<void> {
    return this.step(by, id, 'member.suspend', reason, async (db) => {
      const [row] = await db.$queryRaw<{ was: string | null }[]>`SELECT app_help_suspend(${id}::uuid, ${days}::int) AS was`;
      return row?.was ? { from: row.was, to: 'SUSPENDED', days } : null;
    });
  }

  openAgain(by: AuthMember, id: string, reason: string): Promise<void> {
    return this.step(by, id, 'member.restore', reason, async (db) => {
      const [row] = await db.$queryRaw<{ now: string | null }[]>`SELECT app_help_open_again(${id}::uuid) AS now`;
      return row?.now ? { from: 'SUSPENDED', to: row.now } : null;
    });
  }

  /** One step and its line in the change log, both or none. Nothing back = it does not fit any more (decided meanwhile, a limit). */
  private async step(by: AuthMember, id: string, action: AuditAction, reason: string, work: (db: Db) => Promise<Prisma.InputJsonObject | null>): Promise<void> {
    await this.holds.openDue();
    await this.database.run(actorOf(by), async (db) => {
      const details = await work(db);
      if (!details) throw refuse('MEMBER_STATE_CHANGED', HttpStatus.CONFLICT);
      await writeAudit(db, memberEntry(by, action, id, { ...details, reason }));
    });
    // His open screens show it at once, and those of the staff member too.
    this.live.tell(id, 'session');
    this.live.tell(by.userId, 'approvals');
  }
}
