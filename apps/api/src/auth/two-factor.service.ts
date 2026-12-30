import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { isBackupCode, LIMITS } from '@aangan/validation';
import QRCode from 'qrcode';
import { decryptText, encryptText, keyedHash, randomDigits } from '../common/crypto.js';
import { BrandService } from '../brand/brand.service.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import type { AccountRole } from '../generated/prisma/client.js';
import { type SuperAdminChange, SuperAdminSetting, TWO_FACTOR_FRESH_MS } from '../settings/provider-setting.js';
import { AuthError } from './auth.errors.js';
import { newTotpSecret, otpauthUri, verifyTotp } from './totp.js';

const SECRET_PURPOSE = 'two-factor-secret';
/** 5 wrong codes in a row lock the authenticator step for 15 minutes. */
const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60_000;
/** One-time codes for a lost phone (owner, 21 Dec 2026). */
const BACKUP_CODES = 10;

interface TwoFactorUser {
  twoFactorSecretEncrypted: string | null;
  twoFactorEnabledAt: Date | null;
  twoFactorLastStep: number | null;
}

/** Master Control > Security > "2FA role-wise" (V5-23): which member roles must use 2FA. Missing = off. */
type RoleSwitches = Partial<Record<AccountRole, boolean>>;

function parseRoleSwitches(stored: unknown): RoleSwitches | null {
  if (typeof stored !== 'object' || stored === null) return null;
  const out: RoleSwitches = {};
  for (const [role, on] of Object.entries(stored)) if (typeof on === 'boolean') out[role as AccountRole] = on;
  return out;
}

export interface NewSecret {
  /** The key to type into the authenticator app. */
  secret: string;
  /** The same key as a QR code (SVG text) for scanning. */
  qrSvg: string;
}

interface CodeOwner {
  userId: string;
  role: AccountRole;
  sessionId: string;
  test?: { adminId: string; adminSessionId: string } | null;
}
/** A test account ("Switch panel") has no authenticator: what needs a fresh code asks for that of the Super Admin behind it. */
const codeOwner = (m: CodeOwner): CodeOwner => (m.test ? { userId: m.test.adminId, role: 'SUPER_ADMIN', sessionId: m.test.adminSessionId } : m);

/**
 * Authenticator codes (2FA, V4-10, V5-23). Super Admin and staff always; members when their role's switch is on, or
 * when they turned it on themselves in Settings. The secret is stored encrypted (V5-24); a code works only once;
 * 5 wrong codes in a row lock this step for 15 minutes.
 */
@Injectable()
export class TwoFactorService {
  private readonly roleSwitches: SuperAdminSetting<RoleSwitches>;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly brand: BrandService,
  ) {
    this.roleSwitches = new SuperAdminSetting(database, 'security.two_factor_roles', parseRoleSwitches, 'security.two_factor_roles.change');
  }

  /** The switches of Super Admin (V5-23): the member roles where two-step login is a must. */
  async roles(): Promise<RoleSwitches> {
    return (await this.roleSwitches.read()) ?? {};
  }

  /** ON = the next login of these members asks to set it up; OFF = each member decides again. */
  async changeRoles(by: SuperAdminChange, next: RoleSwitches): Promise<void> {
    await this.roleSwitches.change(by, next, await this.roles());
  }

  /** Must this member pass an authenticator step at login? `enabledAt` = the member already set one up. */
  async required(role: AccountRole, enabledAt: Date | null): Promise<boolean> {
    if (role === 'SUPER_ADMIN' || role === 'STAFF' || enabledAt) return true;
    return (await this.roles())[role] === true;
  }

  /** Is 2FA forced for this role (the member cannot switch it off)? */
  async forced(role: AccountRole): Promise<boolean> {
    return role === 'SUPER_ADMIN' || role === 'STAFF' || (await this.roles())[role] === true;
  }

  /** The QR code (SVG text) for a secret, to scan with the authenticator app. */
  async newSecret(account: string, secret: string = newTotpSecret()): Promise<NewSecret> {
    const qrSvg = await QRCode.toString(otpauthUri(secret, account, (await this.brand.look()).name?.en), { type: 'svg', margin: 1, width: 192 });
    return { secret, qrSvg };
  }

  /**
   * Checks a code against the saved authenticator. With `backup` a 10-digit backup code is good too (each works once);
   * the answer says which one it was. Wrong = TWO_FACTOR_WRONG; too many wrong = TWO_FACTOR_LOCKED.
   */
  async check(userId: string, code: string, backup = false): Promise<'app' | 'backup'> {
    return this.attempt(userId, async (db, user, now) => {
      if (backup && isBackupCode(code)) {
        if (!user.twoFactorEnabledAt) return null;
        const used = await db.twoFactorBackupCode.updateMany({ where: { userId, codeHash: this.backupHash(userId, code), usedAt: null }, data: { usedAt: now } });
        return used.count === 1 ? 'backup' : null;
      }
      const secret = user.twoFactorSecretEncrypted ? decryptText(this.config.hashSecret, SECRET_PURPOSE, user.twoFactorSecretEncrypted) : null;
      const step = secret ? verifyTotp(secret, code, now.getTime(), user.twoFactorLastStep) : null;
      if (step === null) return null;
      // The step is claimed with a guard, so two requests with the same code cannot both pass.
      const claimed = await db.user.updateMany({
        where: { id: userId, OR: [{ twoFactorLastStep: null }, { twoFactorLastStep: { lt: step } }] },
        data: { twoFactorLastStep: step },
      });
      return claimed.count === 1 ? 'app' : null;
    });
  }

  /**
   * The first code of a new authenticator: saves its key (encrypted), switches 2FA on and gives 10 new backup codes (to
   * show once). `replaces` = when the authenticator it takes the place of was made (new phone); null = 2FA was off.
   */
  async enable(userId: string, code: string, secret: string, replaces: Date | null): Promise<string[]> {
    return this.attempt(userId, async (db, _user, now) => {
      const step = verifyTotp(secret, code, now.getTime(), null);
      if (step === null) return null;
      const saved = await db.user.updateMany({
        where: { id: userId, twoFactorEnabledAt: replaces },
        data: { twoFactorSecretEncrypted: encryptText(this.config.hashSecret, SECRET_PURPOSE, secret), twoFactorEnabledAt: now, twoFactorLastStep: step },
      });
      return saved.count === 1 ? this.newBackupCodes(db, userId) : null;
    });
  }

  /** One try of the authenticator step: `verify` gives its result, or null for a wrong code (5 in a row lock the step). */
  private async attempt<T>(userId: string, verify: (db: Db, user: TwoFactorUser, now: Date) => Promise<T | null>): Promise<T> {
    const now = new Date();
    // The verdict is returned and thrown AFTER the database work: an error thrown inside would undo the saved
    // failure count / lock.
    const verdict = await this.database.run({ kind: 'system', reason: 'two-factor check' }, async (db): Promise<{ ok: T } | 'wrong' | 'locked'> => {
      const user = await db.user.findUnique({
        where: { id: userId },
        select: { twoFactorSecretEncrypted: true, twoFactorEnabledAt: true, twoFactorLastStep: true, twoFactorLockedUntil: true, twoFactorFailures: true },
      });
      if (!user) return 'wrong';
      if (user.twoFactorLockedUntil && user.twoFactorLockedUntil > now) return 'locked';
      const ok = await verify(db, user, now);
      const failures = ok === null ? user.twoFactorFailures + 1 : 0;
      const lock = failures >= MAX_FAILURES;
      await db.user.update({
        where: { id: userId },
        data: { twoFactorFailures: lock ? 0 : failures, twoFactorLockedUntil: lock ? new Date(now.getTime() + LOCK_MS) : null },
      });
      return ok !== null ? { ok } : lock ? 'locked' : 'wrong';
    });
    if (verdict === 'locked') throw new AuthError('TWO_FACTOR_LOCKED', HttpStatus.TOO_MANY_REQUESTS);
    if (verdict === 'wrong') throw new AuthError('TWO_FACTOR_WRONG', HttpStatus.BAD_REQUEST);
    return verdict.ok;
  }

  /** 10 new backup codes in place of the old ones. They are shown once; only their keyed hashes are kept. */
  async newBackupCodes(db: Db, userId: string): Promise<string[]> {
    const codes = new Set<string>();
    while (codes.size < BACKUP_CODES) codes.add(randomDigits(LIMITS.backupCode));
    await db.twoFactorBackupCode.deleteMany({ where: { userId } });
    await db.twoFactorBackupCode.createMany({ data: [...codes].map((code) => ({ userId, codeHash: this.backupHash(userId, code) })) });
    return [...codes];
  }

  private backupHash(userId: string, code: string): string {
    return keyedHash(this.config.hashSecret, 'two-factor-backup', `${userId}:${code}`);
  }

  /**
   * Big changes (P1 Master Control, V5-24 "bade kaam se pehle dobara 2FA"): this login must have passed an authenticator
   * check in the last 5 minutes, else TWO_FACTOR_REQUIRED and the screen asks for a code (confirmAgain).
   */
  async requireFresh(member: CodeOwner): Promise<Date> {
    const who = codeOwner(member);
    const session = await this.database.run({ kind: 'member', userId: who.userId, role: who.role }, (db) =>
      db.session.findUnique({ where: { id: who.sessionId }, select: { twoFactorVerifiedAt: true } }),
    );
    const at = session?.twoFactorVerifiedAt;
    if (!at || Date.now() - at.getTime() > TWO_FACTOR_FRESH_MS) throw new AuthError('TWO_FACTOR_REQUIRED', HttpStatus.FORBIDDEN);
    return at;
  }

  /** The code typed again inside the panel: this login counts as freshly checked for 5 minutes. */
  async confirmAgain(member: CodeOwner, code: string): Promise<void> {
    const who = codeOwner(member);
    await this.check(who.userId, code);
    await this.database.run({ kind: 'member', userId: who.userId, role: who.role }, (db) =>
      db.session.update({ where: { id: who.sessionId }, data: { twoFactorVerifiedAt: new Date() } }),
    );
  }

  /**
   * 2FA off: the key, the wrong-code count and every backup code go (Settings, or Super Admin's reset). The caller already
   * checked who asks. False = it was off already.
   */
  async clear(db: Db, userId: string): Promise<boolean> {
    const off = await db.user.updateMany({
      where: { id: userId, twoFactorEnabledAt: { not: null } },
      data: { twoFactorSecretEncrypted: null, twoFactorEnabledAt: null, twoFactorLastStep: null, twoFactorFailures: 0, twoFactorLockedUntil: null },
    });
    await db.twoFactorBackupCode.deleteMany({ where: { userId } });
    return off.count === 1;
  }
}
