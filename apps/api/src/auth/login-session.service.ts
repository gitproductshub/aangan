import { BadRequestException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import { type SuperAdminChange, SuperAdminSetting } from '../settings/provider-setting.js';
import {
  isValidRememberDays,
  type LoginSessionSetting,
  parseLoginSessionSetting,
  SESSION_RULES,
} from './session.rules.js';

/**
 * Super Admin > Master Control > Security > "Login session" (owner rule 15 Dec, V5 point 26): how many days
 * "Remember me" keeps a member logged in without use. Stored in platform_settings, changed only with a fresh
 * 2FA check, every change in the change log. The new value applies at the next login or the next use of a session.
 */
@Injectable()
export class LoginSessionSettingService {
  private readonly setting: SuperAdminSetting<LoginSessionSetting>;

  constructor(database: DatabaseService) {
    this.setting = new SuperAdminSetting(
      database,
      'security.login_session',
      parseLoginSessionSetting,
      'security.login_session.change',
    );
  }

  async current(): Promise<LoginSessionSetting> {
    return (await this.setting.read()) ?? { rememberDays: SESSION_RULES.defaultRememberDays };
  }

  async change(by: SuperAdminChange, rememberDays: number): Promise<void> {
    if (!isValidRememberDays(rememberDays)) {
      throw new BadRequestException({
        code: 'REMEMBER_DAYS_INVALID',
        min: SESSION_RULES.minRememberDays,
        max: SESSION_RULES.maxRememberDays,
      });
    }
    const previous = await this.setting.read();
    await this.setting.change(by, { rememberDays }, previous);
  }
}
