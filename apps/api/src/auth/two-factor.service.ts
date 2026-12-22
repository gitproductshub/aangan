import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import QRCode from 'qrcode';
import { decryptText, encryptText } from '../common/crypto.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';
import type { AccountRole } from '../generated/prisma/client.js';
import { SuperAdminSetting, TWO_FACTOR_FRESH_MS } from '../settings/provider-setting.js';
import { AuthError } from './auth.errors.js';
import { newTotpSecret, otpauthUri, verifyTotp } from './totp.js';

const SECRET_PURPOSE = 'two-factor-secret';
/** 5 wrong codes in a row lock the authenticator step for 15 minutes. */
const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60_000;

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
  ) {
    this.roleSwitches = new SuperAdminSetting(database, 'security.two_factor_roles', parseRoleSwitches, 'security.two_factor_roles.change');
  }

  /** Must this member pass an authenticator step at login? `enabledAt` = the member already set one up. */
  async required(role: AccountRole, enabledAt: Date | null): Promise<boolean> {
    if (role === 'SUPER_ADMIN' || role === 'STAFF' || enabledAt) return true;
    return (await this.roleSwitches.read())?.[role] === true;
  }

  /** Is 2FA forced for this role (the member cannot switch it off)? */
  async forced(role: AccountRole): Promise<boolean> {
    return role === 'SUPER_ADMIN' || role === 'STAFF' || (await this.roleSwitches.read())?.[role] === true;
  }

  /** The QR code (SVG text) for a secret, to scan with the authenticator app. */
  async newSecret(account: string, secret: string = newTotpSecret()): Promise<NewSecret> {
    const qrSvg = await QRCode.toString(otpauthUri(secret, account), { type: 'svg', margin: 1, width: 192 });
    return { secret, qrSvg };
  }

  /**
   * Checks a code. `newSecret` = the member is setting 2FA up: the code must match that secret, and on success it is
   * saved (encrypted) and 2FA is switched on. Otherwise the code must match the saved secret.
   * Wrong = TWO_FACTOR_WRONG; too many wrong = TWO_FACTOR_LOCKED.
   */
  async check(userId: string, code: string, newSecret?: string): Promise<void> {
    const now = new Date();
    // The verdict is returned and thrown AFTER the database work: an error thrown inside would undo the saved
    // failure count / lock.
    const verdict = await this.database.run({ kind: 'system', reason: 'two-factor check' }, async (db): Promise<'ok' | 'wrong' | 'locked'> => {
      const user = await db.user.findUnique({
        where: { id: userId },
        select: { twoFactorSecretEncrypted: true, twoFactorLastStep: true, twoFactorLockedUntil: true, twoFactorFailures: true },
      });
      if (!user) return 'wrong';
      if (user.twoFactorLockedUntil && user.twoFactorLockedUntil > now) return 'locked';

      const secret = newSecret ?? (user.twoFactorSecretEncrypted ? decryptText(this.config.hashSecret, SECRET_PURPOSE, user.twoFactorSecretEncrypted) : null);
      const step = secret ? verifyTotp(secret, code, now.getTime(), newSecret ? null : user.twoFactorLastStep) : null;
      if (secret === null || step === null) {
        const failures = user.twoFactorFailures + 1;
        const lock = failures >= MAX_FAILURES;
        await db.user.update({
          where: { id: userId },
          data: { twoFactorFailures: lock ? 0 : failures, twoFactorLockedUntil: lock ? new Date(now.getTime() + LOCK_MS) : null },
        });
        return lock ? 'locked' : 'wrong';
      }
      // The step is claimed with a guard, so two requests with the same code cannot both pass.
      const claimed = await db.user.updateMany({
        where: {
          id: userId,
          ...(newSecret ? { twoFactorEnabledAt: null } : {}),
          OR: [{ twoFactorLastStep: null }, { twoFactorLastStep: { lt: step } }],
        },
        data: {
          twoFactorLastStep: step,
          twoFactorFailures: 0,
          twoFactorLockedUntil: null,
          ...(newSecret
            ? { twoFactorSecretEncrypted: encryptText(this.config.hashSecret, SECRET_PURPOSE, newSecret), twoFactorEnabledAt: now }
            : {}),
        },
      });
      return claimed.count === 0 ? 'wrong' : 'ok';
    });
    if (verdict === 'locked') throw new AuthError('TWO_FACTOR_LOCKED', HttpStatus.TOO_MANY_REQUESTS);
    if (verdict === 'wrong') throw new AuthError('TWO_FACTOR_WRONG', HttpStatus.BAD_REQUEST);
  }

  /**
   * Big changes (P1 Master Control, V5-24 "bade kaam se pehle dobara 2FA"): this login must have passed an authenticator
   * check in the last 5 minutes, else TWO_FACTOR_REQUIRED and the screen asks for a code (confirmAgain).
   */
  async requireFresh(member: { userId: string; role: AccountRole; sessionId: string }): Promise<void> {
    const session = await this.database.run({ kind: 'member', userId: member.userId, role: member.role }, (db) =>
      db.session.findUnique({ where: { id: member.sessionId }, select: { twoFactorVerifiedAt: true } }),
    );
    const at = session?.twoFactorVerifiedAt?.getTime() ?? 0;
    if (Date.now() - at > TWO_FACTOR_FRESH_MS) throw new AuthError('TWO_FACTOR_REQUIRED', HttpStatus.FORBIDDEN);
  }

  /** The code typed again inside the panel: this login counts as freshly checked for 5 minutes. */
  async confirmAgain(member: { userId: string; role: AccountRole; sessionId: string }, code: string): Promise<void> {
    await this.check(member.userId, code);
    await this.database.run({ kind: 'member', userId: member.userId, role: member.role }, (db) =>
      db.session.update({ where: { id: member.sessionId }, data: { twoFactorVerifiedAt: new Date() } }),
    );
  }

  /** Switches the member's own 2FA off (Settings). The caller already checked a code and that it is not forced. */
  async disable(userId: string): Promise<void> {
    await this.database.run({ kind: 'system', reason: 'two-factor off' }, (db) =>
      db.user.update({
        where: { id: userId },
        data: { twoFactorSecretEncrypted: null, twoFactorEnabledAt: null, twoFactorLastStep: null, twoFactorFailures: 0, twoFactorLockedUntil: null },
      }),
    );
  }
}
