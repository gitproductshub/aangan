import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { keyedHash } from '../common/crypto.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type DbActor } from '../database/database.service.js';
import { type SuperAdminChange, SuperAdminSetting } from '../settings/provider-setting.js';

/** The first six per minute; `tries` = login tries of one connection in 15 minutes and `megabytes` = what one member opens in an hour before Super Admin gets an alert. */
export const LIMIT_NAMES = ['login', 'otpSend', 'otpVerify', 'search', 'perAccount', 'perIp', 'tries', 'megabytes'] as const;
export type LimitName = (typeof LIMIT_NAMES)[number];
export type Limits = Record<LimitName, number>;
/** Lower than this and honest people (many share one connection in India), or Super Admin himself, would stand outside. */
export const LEAST: Limits = { login: 30, otpSend: 10, otpVerify: 30, search: 60, perAccount: 120, perIp: 600, tries: 10, megabytes: 5 };
export const MOST = 100_000;

/** The emergency switches of Super Admin (P1 Master Control; Phase 10.6). Each is over the moment he switches it back. `oldApps`: a bad version of the app is switched off (V5-19; Phase 10.14). */
export const EMERGENCIES = ['maintenance', 'readOnly', 'signup', 'listing', 'google', 'oldApps'] as const;
export type EmergencyName = (typeof EMERGENCIES)[number];
/** Only what is stopped now, with the time since when. */
export type Stopped = Partial<Record<EmergencyName, string>>;
const stopped = (stored: unknown): Stopped | null => {
  if (typeof stored !== 'object' || stored === null) return null;
  return Object.fromEntries(EMERGENCIES.flatMap((name) => {
    const since = (stored as Record<string, unknown>)[name];
    return typeof since === 'string' && !Number.isNaN(Date.parse(since)) ? [[name, since]] : [];
  }));
};

const SYSTEM: DbActor = { kind: 'system', reason: 'limits and blocked connections' };
const EVERY_MS = 15_000;
const ADMIN_MS = 60_000;
const known = (stored: unknown): Partial<Limits> | null => {
  if (typeof stored !== 'object' || stored === null) return null;
  return Object.fromEntries(LIMIT_NAMES.flatMap((name) => {
    const n = (stored as Record<string, unknown>)[name];
    return Number.isInteger(n) && (n as number) >= LEAST[name] && (n as number) <= MOST ? [[name, n as number]] : [];
  }));
};

/**
 * What the door of the API needs on every request: the limits in force and the blocked connections (Phase 10.4). Kept in memory and asked again every
 * 15 seconds, so no request waits for the database; without it the last known (at first: those of the server) count.
 */
@Injectable()
export class GateService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('Gate');
  private readonly setting: SuperAdminSetting<Partial<Limits>>;
  private readonly emergency: SuperAdminSetting<Stopped>;
  private chosen: Partial<Limits> = {};
  private stops: Stopped = {};
  private blocked = new Map<string, Date | null>();
  /** Logins of a Super Admin seen a moment ago (hash of the token). */
  private readonly admins = new Map<string, { yes: boolean; until: number }>();
  private timer: NodeJS.Timeout | undefined;
  private over = false;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
  ) {
    this.setting = new SuperAdminSetting(database, 'limits', known, 'limits.change');
    this.emergency = new SuperAdminSetting(database, 'emergency', stopped, 'emergency.change');
  }

  onApplicationBootstrap(): void {
    const again = async () => {
      await this.refresh().catch(() => this.logger.warn('limits and blocked connections could not be read, the last ones stay'));
      if (this.over) return;
      this.timer = setTimeout(() => void again(), EVERY_MS);
      this.timer.unref();
    };
    void again();
  }

  onModuleDestroy(): void {
    this.over = true;
    clearTimeout(this.timer);
  }

  async refresh(): Promise<void> {
    this.chosen = (await this.setting.read()) ?? {};
    this.stops = (await this.emergency.read()) ?? {};
    const rows = await this.database.run(SYSTEM, (db) => db.blockedIp.findMany({ where: { openedAt: null, OR: [{ until: null }, { until: { gt: new Date() } }] }, select: { net: true, until: true } }));
    this.blocked = new Map(rows.map((r) => [r.net, r.until]));
  }

  /** How the server came (its own settings). */
  defaults(): Limits {
    const { perIpPerMinute, perAccountPerMinute, ...routes } = this.config.rateLimits;
    return { ...routes, perAccount: perAccountPerMinute, perIp: perIpPerMinute, tries: 50, megabytes: 50 };
  }

  limits(): Limits {
    return { ...this.defaults(), ...this.chosen };
  }

  async change(by: SuperAdminChange, next: Limits): Promise<void> {
    await this.setting.change(by, next, this.limits());
    this.chosen = next;
  }

  stopped(): Stopped {
    return this.stops;
  }

  async stop(by: SuperAdminChange, next: Stopped): Promise<void> {
    await this.emergency.change(by, next, this.stops);
    this.stops = next;
  }

  isBlocked(net: string | null): boolean {
    if (net === null || !this.blocked.has(net)) return false;
    const until = this.blocked.get(net);
    return !until || until > new Date();
  }

  /** Super Admin can never lock himself out (DECISIONS.md, Part 10, rule 9): his login works from a blocked connection too. */
  async isSuperAdmin(token: string | undefined): Promise<boolean> {
    if (!token) return false;
    const tokenHash = keyedHash(this.config.hashSecret, 'session', token);
    const now = Date.now();
    const kept = this.admins.get(tokenHash);
    if (kept && kept.until > now) return kept.yes;
    const found = await this.database.run(SYSTEM, (db) => db.session.findFirst({ where: { tokenHash, revokedAt: null, expiresAt: { gt: new Date() }, user: { role: 'SUPER_ADMIN', status: 'ACTIVE' } }, select: { id: true } }));
    for (const [key, { until }] of this.admins) if (until <= now) this.admins.delete(key);
    this.admins.set(tokenHash, { yes: found !== null, until: now + ADMIN_MS });
    return found !== null;
  }

  /** Whose login it is, for an alert. */
  async memberOf(token: string): Promise<string | undefined> {
    const tokenHash = keyedHash(this.config.hashSecret, 'session', token);
    return (await this.database.run(SYSTEM, (db) => db.session.findUnique({ where: { tokenHash }, select: { userId: true } })))?.userId;
  }
}
