import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import type { AuthMember } from '../auth/auth.service.js';
import { type LoginMethod, LoginMethodService } from '../auth/login-method.service.js';
import { LoginSessionSettingService } from '../auth/login-session.service.js';
import { SESSION_RULES } from '../auth/session.rules.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { CaptchaService, DEFAULT_CAPTCHA } from '../captcha/captcha.service.js';
import type { CaptchaProviderId } from '../captcha/captcha.types.js';
import type { KeyCheck } from '../common/key-check.js';
import { MessagingService } from '../messaging/messaging.service.js';
import type { EmailProviderId } from '../messaging/messaging.types.js';
import { DEFAULT_TRANSLATION, TranslationService } from '../translation/translation.service.js';
import type { TranslationProviderId } from '../translation/translation.types.js';

export const LOGIN_SETTINGS = ['method', 'email', 'remember', 'captcha', 'translation'] as const;
export type LoginSetting = (typeof LOGIN_SETTINGS)[number];

/** One value for each setting; "remember" is a number of days. null = no company has its keys. */
type Values = Record<LoginSetting, string | null>;

export interface LoginSettingsView {
  now: Values;
  /** How Aangan came, for "Reset to default". */
  defaults: Values;
  /** What can be chosen now: only companies whose keys are in the settings of the server. */
  can: Record<Exclude<LoginSetting, 'remember'>, string[]>;
  /** Public keys, to try a security check before it is chosen. */
  siteKeys: Partial<Record<CaptchaProviderId, string>>;
}

const refuse = (code: string) => new HttpException({ statusCode: HttpStatus.BAD_REQUEST, code }, HttpStatus.BAD_REQUEST);

/**
 * Super Admin > Aangan control > "Login and OTP" (V5-20, V5-25, V5-26, V5-27; Phase 10.3). Nobody can be locked out by it:
 * a company is asked first whether it takes our key, and login by email cannot be switched off without a working SMS company.
 */
@Injectable()
export class LoginSettingsService {
  constructor(
    private readonly twoFactor: TwoFactorService,
    private readonly method: LoginMethodService,
    private readonly session: LoginSessionSettingService,
    private readonly messaging: MessagingService,
    private readonly captcha: CaptchaService,
    private readonly translation: TranslationService,
  ) {}

  async view(): Promise<LoginSettingsView> {
    const [method, email, { rememberDays }, captcha, translation] = await Promise.all([this.method.current(), this.messaging.emailProvider(), this.session.current(), this.captcha.provider(), this.translation.provider()]);
    const can = {
      method: this.method.phoneReady() ? ['email', 'phone', 'both'] : ['email'],
      email: this.messaging.emailProviders(),
      captcha: this.captcha.available(),
      translation: this.translation.available(),
    };
    return {
      now: { method, email, remember: String(rememberDays), captcha, translation },
      defaults: {
        method: 'email',
        email: can.email[0] ?? null,
        remember: String(SESSION_RULES.defaultRememberDays),
        captcha: DEFAULT_CAPTCHA,
        // Without its key it does nothing: the same as Off.
        translation: can.translation.includes(DEFAULT_TRANSLATION) ? DEFAULT_TRANSLATION : 'off',
      },
      can,
      siteKeys: Object.fromEntries(this.captcha.configuredAdapters().map((a) => [a.id, a.siteKey])),
    };
  }

  async change(admin: AuthMember, what: LoginSetting, value: string, reason: string): Promise<void> {
    const by = { userId: admin.userId, twoFactorVerifiedAt: await this.twoFactor.requireFresh(admin), reason };
    const { now, can } = await this.view();
    if (what !== 'remember' && !can[what].includes(value)) throw refuse(what === 'method' ? 'SMS_NOT_READY' : 'COMPANY_NO_KEY');
    if (now[what] === value) return;
    switch (what) {
      case 'method':
        return this.method.change(by, value as LoginMethod);
      case 'remember':
        return this.session.change(by, Number(value));
      case 'email':
        await answers(this.messaging.emailAdapters().find((a) => a.id === value));
        return this.messaging.changeEmailProvider(by, value as EmailProviderId);
      case 'captcha':
        await answers(this.captcha.configuredAdapters().find((a) => a.id === value));
        return this.captcha.changeProvider(by, value as CaptchaProviderId);
      case 'translation':
        await answers(this.translation.adapter(value));
        return this.translation.changeProvider(by, value as TranslationProviderId);
    }
  }

  /** All five as Aangan came with them. */
  async reset(admin: AuthMember, reason: string): Promise<void> {
    await this.twoFactor.requireFresh(admin);
    const { now, defaults } = await this.view();
    for (const what of LOGIN_SETTINGS) {
      const value = defaults[what];
      if (value !== null && value !== now[what]) await this.change(admin, what, value, reason);
    }
  }

  /** An email to himself through one company, before it is chosen. */
  async testEmail(admin: AuthMember, provider: string): Promise<{ to: string }> {
    if (!admin.email || !this.messaging.emailProviders().some((p) => p === provider)) throw refuse('COMPANY_NO_KEY');
    try {
      await this.messaging.sendTest(admin.email, provider as EmailProviderId);
    } catch {
      throw refuse('COMPANY_NO_ANSWER');
    }
    return { to: admin.email };
  }

  /** The box he just solved, checked by that company: right key, right address of the website. */
  async testCaptcha(provider: string, token: string): Promise<void> {
    const adapter = this.captcha.configuredAdapters().find((a) => a.id === provider);
    if (!adapter) throw refuse('COMPANY_NO_KEY');
    const { human } = await adapter.verify(token).catch(() => ({ human: false }));
    if (!human) throw refuse('COMPANY_NO_ANSWER');
  }
}

/** A company that refuses our key, or is not there, must never take over ("Off" has no company). */
async function answers(company: { checkKeys(): Promise<KeyCheck> } | undefined): Promise<void> {
  if (company && (await company.checkKeys().catch(() => 'unreachable')) !== 'ok') throw refuse('COMPANY_NO_ANSWER');
}
