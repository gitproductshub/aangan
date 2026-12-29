import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { OtpPurpose } from '../generated/prisma/client.js';
import { keyedHash, randomDigits, randomToken, sameHash } from '../common/crypto.js';
import { cleanEmail, normalizeEmail } from '../common/email.js';
import type { Locale } from '../common/locale.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { DatabaseService, type Db } from '../database/database.service.js';
import { MessagingService } from '../messaging/messaging.service.js';
import { OtpError } from './otp.errors.js';
import { OTP_RULES as R } from './otp.rules.js';

const SYSTEM = { kind: 'system', reason: 'otp' } as const;
/** Support sees the codes of the last day. */
const SHOWN_MS = 24 * 60 * 60_000;

export interface CodeStanding {
  /** The last code; null = none in the last 24 hours. */
  sentAt: string | null;
  /** It was typed in. */
  used: boolean;
  /** No new one before this: 5 wrong codes, or too many asked for in an hour. */
  why: 'WRONG' | 'MANY' | null;
  waitUntil: string | null;
}

/**
 * Email OTP (V5-20): create, send, check, and hand a one-time proof to the next step.
 * The database keeps only keyed hashes: never the code, never the email address.
 */
@Injectable()
export class OtpService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly messaging: MessagingService,
  ) {}

  /** For support (Phase 9.8): when the last code went out, whether it was typed in, and until when no new one can. Never the code itself. */
  async standing(email: string, purpose: OtpPurpose): Promise<CodeStanding> {
    const target = this.target(email);
    const now = Date.now();
    const rows = await this.database.run(SYSTEM, (db) =>
      db.otpChallenge.findMany({ where: { targetHash: target, purpose, createdAt: { gt: new Date(now - SHOWN_MS) } }, orderBy: { createdAt: 'desc' }, select: { createdAt: true, verifiedAt: true, lockedUntil: true } }),
    );
    const lock = rows.map((r) => r.lockedUntil?.getTime() ?? 0).filter((until) => until > now);
    const unused = rows.filter((r) => r.verifiedAt === null && r.createdAt.getTime() > now - 60 * 60_000);
    const full = unused.length >= R.perHour.EMAIL ? unused.at(-1)!.createdAt.getTime() + 60 * 60_000 : 0;
    const [last] = rows;
    return {
      sentAt: last?.createdAt.toISOString() ?? null,
      used: last ? last.verifiedAt !== null : false,
      why: lock.length > 0 ? 'WRONG' : full ? 'MANY' : null,
      waitUntil: lock.length > 0 ? new Date(Math.max(...lock)).toISOString() : full ? new Date(full).toISOString() : null,
    };
  }

  async sendEmail(input: { email: string; purpose: OtpPurpose; locale: Locale }): Promise<{
    resendAfterSeconds: number;
    expiresInSeconds: number;
  }> {
    if (!this.messaging.canSend('EMAIL')) throw new OtpError('SERVICE_UNAVAILABLE', HttpStatus.SERVICE_UNAVAILABLE);
    const target = this.target(input.email);
    const code = randomDigits(R.digits);

    const id = await this.database.run(SYSTEM, async (db) => {
      await this.serialize(db, target, input.purpose);
      const now = Date.now();
      await this.assertNotLocked(db, target, input.purpose, now);

      const recent = await db.otpChallenge.findMany({
        where: { targetHash: target, purpose: input.purpose, createdAt: { gt: new Date(now - 60 * 60_000) } },
        orderBy: { createdAt: 'asc' },
        select: { createdAt: true, verifiedAt: true },
      });
      const last = recent.at(-1);
      if (last && now - last.createdAt.getTime() < R.resendAfterMs) {
        throw OtpError.wait('OTP_TOO_SOON', R.resendAfterMs - (now - last.createdAt.getTime()));
      }
      // Only codes that were never typed in correctly count (owner rule 17 Dec).
      const unused = recent.filter((c) => c.verifiedAt === null);
      const first = unused[0];
      if (first && unused.length >= R.perHour.EMAIL) {
        throw OtpError.wait('OTP_HOURLY_LIMIT', first.createdAt.getTime() + 60 * 60_000 - now);
      }

      // A new code replaces the old one: only the latest code works.
      await db.otpChallenge.updateMany({
        where: { targetHash: target, purpose: input.purpose, verifiedAt: null, expiresAt: { gt: new Date(now) } },
        data: { expiresAt: new Date(now) },
      });
      const row = await db.otpChallenge.create({
        data: {
          purpose: input.purpose,
          channel: 'EMAIL',
          targetHash: target,
          codeHash: this.codeHash(target, input.purpose, code),
          expiresAt: new Date(now + R.validMs),
          createdAt: new Date(now),
        },
        select: { id: true },
      });
      return row.id;
    });

    try {
      await this.messaging.sendEmailOtp(cleanEmail(input.email), code, input.locale, input.purpose);
    } catch {
      // Not delivered: this code must not work (the member asks again after 30 seconds).
      await this.database.run(SYSTEM, (db) =>
        db.otpChallenge.update({ where: { id }, data: { expiresAt: new Date() } }),
      );
      throw new OtpError('SERVICE_UNAVAILABLE', HttpStatus.SERVICE_UNAVAILABLE);
    }
    return { resendAfterSeconds: R.resendAfterMs / 1000, expiresInSeconds: R.validMs / 1000 };
  }

  /** Checks the code. Right: returns a one-time proof for the next step. Wrong 5 times: 15 minutes locked. */
  async verifyEmail(input: { email: string; purpose: OtpPurpose; code: string }): Promise<{ proof: string }> {
    const target = this.target(input.email);
    const result = await this.database.run(SYSTEM, async (db) => {
      await this.serialize(db, target, input.purpose);
      const now = Date.now();
      await this.assertNotLocked(db, target, input.purpose, now);

      const challenge = await db.otpChallenge.findFirst({
        where: { targetHash: target, purpose: input.purpose, verifiedAt: null, expiresAt: { gt: new Date(now) } },
        orderBy: { createdAt: 'desc' },
      });
      if (!challenge) return { error: new OtpError('OTP_EXPIRED', HttpStatus.BAD_REQUEST) };

      const right = /^\d{6}$/.test(input.code) && sameHash(this.codeHash(target, input.purpose, input.code), challenge.codeHash);
      if (!right) {
        const attempts = challenge.attempts + 1;
        const locked = attempts >= R.maxWrong;
        await db.otpChallenge.update({
          where: { id: challenge.id },
          data: {
            attempts,
            ...(locked ? { lockedUntil: new Date(now + R.lockMs), expiresAt: new Date(now) } : {}),
          },
        });
        // Return (not throw) so the attempt count is saved: a thrown error would roll the transaction back.
        return {
          error: locked
            ? OtpError.wait('OTP_LOCKED', R.lockMs)
            : new OtpError('OTP_WRONG', HttpStatus.BAD_REQUEST, { attemptsLeft: R.maxWrong - attempts }),
        };
      }

      const proof = randomToken();
      await db.otpChallenge.update({
        where: { id: challenge.id },
        data: {
          verifiedAt: new Date(now),
          proofHash: this.proofHash(proof),
          proofExpiresAt: new Date(now + R.proofValidMs),
        },
      });
      return { proof };
    });
    if ('error' in result) throw result.error;
    return { proof: result.proof };
  }

  /**
   * Used by login / registration (Phases 1.5, 1.7): true once for a fresh proof of this email + purpose,
   * false for anything else (unknown, expired, already used, other email, other purpose).
   */
  async useProof(input: { proof: string; email: string; purpose: OtpPurpose }): Promise<boolean> {
    return this.proofCheck(input, true);
  }

  /** Same check as useProof, without using the proof up (registration asks first, uses it at the end). */
  async proofIsValid(input: { proof: string; email: string; purpose: OtpPurpose }): Promise<boolean> {
    return this.proofCheck(input, false);
  }

  private async proofCheck(input: { proof: string; email: string; purpose: OtpPurpose }, use: boolean): Promise<boolean> {
    const now = new Date();
    const where = {
      proofHash: this.proofHash(input.proof),
      targetHash: this.target(input.email),
      purpose: input.purpose,
      proofUsedAt: null,
      proofExpiresAt: { gt: now },
    };
    if (!use) return (await this.database.run(SYSTEM, (db) => db.otpChallenge.count({ where }))) === 1;
    const used = await this.database.run(SYSTEM, (db) => db.otpChallenge.updateMany({ where, data: { proofUsedAt: now } }));
    return used.count === 1;
  }

  private target(email: string): string {
    return keyedHash(this.config.hashSecret, 'otp-target-email', normalizeEmail(email));
  }

  private codeHash(target: string, purpose: OtpPurpose, code: string): string {
    return keyedHash(this.config.hashSecret, 'otp-code', `${target}:${purpose}:${code}`);
  }

  private proofHash(proof: string): string {
    return keyedHash(this.config.hashSecret, 'otp-proof', proof);
  }

  /** Two requests for the same address + purpose run one after the other, so limits cannot be raced. */
  private async serialize(db: Db, target: string, purpose: OtpPurpose): Promise<void> {
    const key = `otp:${target}:${purpose}`;
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
  }

  private async assertNotLocked(db: Db, target: string, purpose: OtpPurpose, now: number): Promise<void> {
    const lock = await db.otpChallenge.findFirst({
      where: { targetHash: target, purpose, lockedUntil: { gt: new Date(now) } },
      orderBy: { lockedUntil: 'desc' },
      select: { lockedUntil: true },
    });
    if (lock?.lockedUntil) throw OtpError.wait('OTP_LOCKED', lock.lockedUntil.getTime() - now);
  }
}
