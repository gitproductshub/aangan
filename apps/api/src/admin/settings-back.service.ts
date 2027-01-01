import { isDeepStrictEqual } from 'node:util';
import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { BANNED_WORDS, FEATURE_LOOKS, FEATURE_PLANS, FEATURES, isFeature, SITE_FEATURES } from '@aangan/validation';
import { AGREEMENT_DEFAULTS } from '../agreements/agreement-rules.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import { DEFAULT_DEMO } from '../auth/demo-setting.service.js';
import { DEFAULT_DEVICES } from '../auth/device-limit.service.js';
import { SESSION_RULES } from '../auth/session.rules.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { DatabaseService } from '../database/database.service.js';
import { type FeatureChange, FeaturesAdminService } from '../features/features-admin.service.js';
import type { AccountRole } from '../generated/prisma/client.js';
import { FREE_LISTINGS } from '../listings/free-listings.service.js';
import { PER_DAY } from '../listings/per-day.service.js';
import { VIDEO_MINUTES } from '../listings/video-minutes.service.js';
import { LiveEvents } from '../live/live-events.js';
import { MapService } from '../map/map.service.js';
import type { MapProviderId } from '../map/map.types.js';
import { PLAN_DEFAULTS } from '../plans/plan-defaults.js';
import { PAYMENT_DEFAULTS, PaymentSettingsService } from '../payments/payment-settings.service.js';
import { PLACE_DEFAULTS, PLACE_KEYS } from '../places/place-prices.service.js';
import { PLAN_KEYS } from '../plans/plans.service.js';
import { settingNamed } from '../settings/provider-setting.js';
import { NEWEST } from '../site/site-home.service.js';
import { SupportRulesService } from '../support/support-rules.service.js';
import { GateService } from '../watch/gate.service.js';
import { type AuditFact, auditFacts } from './audit-facts.js';
import { type LoginSetting, LoginSettingsService } from './login-settings.service.js';
import { type Json, undone } from './settings-back.js';

/** These ask a company first, or have a rule of their own: they go back the way they are changed. */
const BY_LOGIN: Record<string, LoginSetting> = { 'login.method': 'method', 'login.email_provider': 'email', 'security.captcha_provider': 'captcha', 'translation.provider': 'translation' };
const MAP = 'map.provider';
/** Which way money comes, and to whom: also not in the settings file. */
const PAYMENT: Record<string, 'method' | 'upi'> = { 'payment.method': 'method', 'payment.upi': 'upi' };

/** What the settings file holds: no company (its keys belong to one server), no emergency switch, nothing about one member, and not who may look at the private data of a broker. */
const IN_FILE = ['limits', 'security.two_factor_roles', 'security.device_limits', 'security.login_session', 'demo.config', 'news.off', 'listings.per_day', 'enquiries.per_day', 'listings.free_per_customer', 'listings.video_minutes', 'agreement.days', 'agreement.line', 'agreement.off', 'words.banned', 'support.time', 'support.answer', 'support.kinds', 'support.numbers', 'support.staff', 'site.home', ...PLAN_KEYS.map(({ key }) => key), ...PLACE_KEYS.map(({ key }) => key)];
const FILE = { aangan: 'settings', version: 1 } as const;
export interface SettingsFile {
  aangan: 'settings';
  version: 1;
  at: string;
  settings: Record<string, Json>;
  features: FeatureChange[];
}
export interface Difference {
  action: string;
  facts: AuditFact[];
}

const refuse = (code: string, status = HttpStatus.BAD_REQUEST) => new HttpException({ statusCode: status, code }, status);
type Details = { from?: Json; to?: Json; feature?: string; scope?: string; role?: string; plan?: string; timed?: boolean; ended?: string; was?: { state: string; from: string | null; until: string | null } | null };
interface Entry {
  action: string;
  entityType: string | null;
  entityId: string | null;
  details: unknown;
}

/** Can this line of "Who changed what" be taken back? A setting that nobody had chosen before has "Reset to default". */
export function canGoBack({ action, entityType, entityId, details }: Entry): boolean {
  const d = (details ?? {}) as Details;
  if (action === 'feature.change') return d.was !== undefined;
  if (action === 'feature.reset') return typeof d.ended === 'string';
  return entityType === 'platform_setting' && entityId !== null && d.from !== undefined && d.from !== null && !isDeepStrictEqual(d.from, d.to);
}

/** Going back to how it was, and the settings as a file (P1 Master Control "History aur Rollback, settings export / import"; Phase 10.6). */
@Injectable()
export class SettingsBackService {
  constructor(
    private readonly database: DatabaseService,
    private readonly twoFactor: TwoFactorService,
    private readonly login: LoginSettingsService,
    private readonly features: FeaturesAdminService,
    private readonly map: MapService,
    private readonly gate: GateService,
    private readonly live: LiveEvents,
    private readonly support: SupportRulesService,
    private readonly payment: PaymentSettingsService,
  ) {}

  /** One line of the change log back. It is a change like every other: reason, authenticator code, a line of its own. */
  async back(admin: AuthMember, id: string, reason: string): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    const row = await this.database.run({ kind: 'member', userId: admin.userId, role: admin.role as AccountRole }, (db) => db.auditLog.findUnique({ where: { id }, select: { action: true, entityType: true, entityId: true, details: true } }));
    if (!row) throw refuse('NOT_FOUND', HttpStatus.NOT_FOUND);
    if (!canGoBack(row)) throw refuse('BACK_NOT_POSSIBLE');
    const d = row.details as Details;
    if (row.action === 'feature.reset') return this.features.restore(admin, new Date(d.ended!), reason);
    if (row.action === 'feature.change') {
      const { was } = d;
      const who = { feature: d.feature!, scope: d.scope as FeatureChange['scope'], role: d.role as FeatureChange['role'], plan: d.plan as FeatureChange['plan'], memberId: row.entityType === 'user' ? row.entityId! : undefined };
      return this.features.change(admin, { ...who, timed: d.timed, ...(was ? { to: was.state as FeatureChange['to'], from: was.from ?? undefined, until: was.until ?? undefined } : { to: 'SAME' }) }, reason);
    }
    const key = row.entityId!;
    const next = undone(await this.now(key), d.from, d.to);
    if (next === undefined) throw refuse('BACK_NOT_POSSIBLE');
    await this.put(admin, key, next, reason);
  }

  async file(admin: AuthMember): Promise<SettingsFile> {
    const settings: Record<string, Json> = {};
    for (const key of IN_FILE) settings[key] = (await this.now(key)) ?? null;
    return { ...FILE, at: new Date().toISOString(), settings, features: await this.features.lasting(admin) };
  }

  /** What would be another way with this file; nothing is changed. */
  async check(admin: AuthMember, text: string): Promise<Difference[]> {
    const { settings, features } = await this.differences(admin, read(text));
    return [
      ...settings.map(({ key, now, next }) => ({ action: settingNamed(this.database, key)!.action, facts: auditFacts(settingNamed(this.database, key)!.action, { from: now, to: next }) })),
      ...features.map(({ now, ...change }) => ({ action: 'feature.change', facts: auditFacts('feature.change', { ...change, from: now, to: change.to === 'SAME' ? 'ON' : change.to }) })),
    ];
  }

  async use(admin: AuthMember, text: string, reason: string): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    const { settings, features } = await this.differences(admin, read(text));
    for (const { key, next } of settings) await this.put(admin, key, next, reason);
    for (const { feature, scope, role, plan, to } of features) await this.features.change(admin, { feature, scope, role, plan, to }, reason);
  }

  private async differences(admin: AuthMember, file: SettingsFile) {
    const settings: { key: string; now: Json; next: Json }[] = [];
    for (const key of IN_FILE) {
      if (file.settings[key] === undefined || file.settings[key] === null) continue;
      const next = settingNamed(this.database, key)!.parse(file.settings[key]) as Json | null;
      if (next === null) throw refuse('FILE_NOT_OURS');
      const now = (await this.now(key))!;
      if (!same(now, next)) settings.push({ key, now, next });
    }
    const here = await this.features.lasting(admin);
    const name = (c: FeatureChange) => [c.feature, c.scope, c.role, c.plan].join(' ');
    const features = [
      ...file.features.flatMap((c) => {
        const now = here.find((h) => name(h) === name(c))?.to ?? 'ON';
        return now === c.to ? [] : [{ ...c, now }];
      }),
      ...here.flatMap((h) => (file.features.some((c) => name(c) === name(h)) ? [] : [{ ...h, to: 'SAME' as const, now: h.to }])),
    ];
    return { settings, features };
  }

  /** In force now; for one that was never chosen, how Aangan came. */
  private async now(key: string): Promise<Json | undefined> {
    const chosen = (await settingNamed(this.database, key)?.read()) as Json | null | undefined;
    if (key === 'limits') return this.gate.limits();
    return chosen ?? this.first()[key];
  }
  private first(): Record<string, Json> {
    return {
      'security.two_factor_roles': {},
      'security.device_limits': { ...DEFAULT_DEVICES },
      'security.login_session': { rememberDays: SESSION_RULES.defaultRememberDays },
      'demo.config': DEFAULT_DEMO as unknown as Json,
      'news.off': [],
      'listings.per_day': PER_DAY.listings,
      'enquiries.per_day': PER_DAY.enquiries,
      'listings.free_per_customer': FREE_LISTINGS,
      'listings.video_minutes': VIDEO_MINUTES,
      'agreement.days': AGREEMENT_DEFAULTS.days,
      'agreement.line': { ...AGREEMENT_DEFAULTS.line },
      'agreement.off': [],
      'words.banned': [...BANNED_WORDS],
      'site.home': NEWEST,
      'payment.method': { ...PAYMENT_DEFAULTS.method },
      'payment.upi': { ...PAYMENT_DEFAULTS.upi },
      ...Object.fromEntries(PLAN_KEYS.map(({ role, tier, key }) => [key, PLAN_DEFAULTS[role][tier] as unknown as Json])),
      ...Object.fromEntries(PLACE_KEYS.map(({ what, key }) => [key, PLACE_DEFAULTS[what] as unknown as Json])),
      ...Object.fromEntries(Object.entries(this.support.defaults).map(([name, value]) => [`support.${name}`, value as Json])),
    };
  }

  private async put(admin: AuthMember, key: string, value: Json, reason: string): Promise<void> {
    const by = { userId: admin.userId, twoFactorVerifiedAt: await this.twoFactor.requireFresh(admin), reason };
    if (BY_LOGIN[key]) return this.login.change(admin, BY_LOGIN[key], String(value), reason);
    if (PAYMENT[key]) return this.payment.change(admin, { [PAYMENT[key]]: value }, reason);
    if (key === MAP) return this.map.change(by, value as MapProviderId);
    const setting = settingNamed(this.database, key);
    const next = setting?.parse(value) as Json | null | undefined;
    if (!setting || next === null || next === undefined) throw refuse('BACK_NOT_POSSIBLE');
    const now = await this.now(key);
    if (same(now, next)) return;
    await setting.change(by, next as never, (now ?? null) as never);
    // The limits and the emergency switches are kept in memory at the door.
    await this.gate.refresh();
    this.live.tellAll('notices');
  }
}

const same = (a: Json | undefined, b: Json | undefined): boolean => (Array.isArray(a) && Array.isArray(b) ? isDeepStrictEqual([...a].sort(), [...b].sort()) : isDeepStrictEqual(a, b));

/** Only a file that "Save the settings" of Aangan made. */
function read(text: string): SettingsFile {
  let file: Partial<SettingsFile>;
  try {
    file = JSON.parse(text) as Partial<SettingsFile>;
  } catch {
    throw refuse('FILE_NOT_OURS');
  }
  const { settings, features } = file ?? {};
  if (file?.aangan !== FILE.aangan || file.version !== FILE.version || typeof settings !== 'object' || settings === null || !Array.isArray(features)) throw refuse('FILE_NOT_OURS');
  const states: readonly string[] = ['ON', ...FEATURE_LOOKS];
  const plans: readonly string[] = FEATURE_PLANS;
  const clean = features.map((line): FeatureChange => {
    const { feature, scope, role, plan, to } = line ?? ({} as Partial<FeatureChange> as FeatureChange);
    const site = Object.hasOwn(SITE_FEATURES, String(feature));
    const roles: readonly string[] = site || !isFeature(String(feature)) ? [] : FEATURES[feature as keyof typeof FEATURES].roles;
    const right =
      isFeature(String(feature)) &&
      states.includes(to) &&
      !(site && to === 'LOCK') &&
      !(feature === 'panel' && (scope === 'ALL' || to === 'HIDDEN')) &&
      (scope === 'ALL' ? !role && !plan : (scope === 'ROLE' || scope === 'PLAN') && !site && roles.includes(String(role)) && (scope === 'PLAN' ? plans.includes(String(plan)) : !plan));
    if (!right) throw refuse('FILE_NOT_OURS');
    return { feature, scope, to, ...(role && { role }), ...(plan && { plan }) };
  });
  return { ...FILE, at: '', settings: settings as Record<string, Json>, features: clean };
}
