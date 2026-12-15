import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import { MessagingService } from '../messaging/messaging.service.js';
import { type SuperAdminChange, SuperAdminSetting } from '../settings/provider-setting.js';

/** Super Admin > Settings > Login aur OTP > "Login method" (owner rule 15 Dec, V5 point 27). Default: email. */
export const LOGIN_METHODS = ['email', 'phone', 'both'] as const;
export type LoginMethod = (typeof LOGIN_METHODS)[number];

/** What the login screen shows. Super Admin and staff can always log in, whatever the method (V5-27). */
export interface LoginOptions {
  method: LoginMethod;
  /** Google + Email OTP (off only in "phone" mode). */
  email: boolean;
  /** +91 phone + SMS OTP (only in "phone" / "both" mode, which need a working SMS provider). */
  phone: boolean;
}

function parseLoginMethod(stored: unknown): LoginMethod | null {
  return LOGIN_METHODS.includes(stored as LoginMethod) ? (stored as LoginMethod) : null;
}

export function loginOptions(method: LoginMethod): LoginOptions {
  return { method, email: method !== 'phone', phone: method !== 'email' };
}

@Injectable()
export class LoginMethodService {
  private readonly logger = new Logger(LoginMethodService.name);
  private readonly setting: SuperAdminSetting<LoginMethod>;

  constructor(
    database: DatabaseService,
    private readonly messaging: MessagingService,
  ) {
    this.setting = new SuperAdminSetting(database, 'login.method', parseLoginMethod, 'login.method.change');
  }

  /**
   * Phone login is possible only with a connected SMS provider (V5-20). No provider is connected yet (owner: not
   * now), so "phone" and "both" cannot be chosen. When one is connected, its "Test OTP" must pass too (V5-27).
   */
  phoneReady(): boolean {
    return this.messaging.canSend('SMS');
  }

  /** The method in force. A stored phone method without a working SMS provider falls back to email. */
  async current(): Promise<LoginMethod> {
    const chosen = await this.setting.read();
    if (chosen && chosen !== 'email' && !this.phoneReady()) {
      this.logger.warn(`Login method "${chosen}" needs an SMS provider; using email`);
      return 'email';
    }
    return chosen ?? 'email';
  }

  async options(): Promise<LoginOptions> {
    return loginOptions(await this.current());
  }

  /** Super Admin switch with 2FA confirm and change log (audit_logs, append-only). */
  async change(by: SuperAdminChange, next: LoginMethod): Promise<void> {
    if (next !== 'email' && !this.phoneReady()) throw new BadRequestException({ code: 'SMS_NOT_READY' });
    await this.setting.change(by, next, await this.setting.read());
  }
}
