import { Body, Controller, Get, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import type { AuthMember } from '../auth/auth.service.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { CleanText, IsReason } from '../common/validators.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { RateLimit } from '../rate-limit/rate-limit.js';
import { LOGIN_SETTINGS, type LoginSetting, LoginSettingsService, type LoginSettingsView } from './login-settings.service.js';

class WhyBody {
  @CleanText()
  @IsReason()
  reason!: string;
}
class LoginChangeBody extends WhyBody {
  @IsIn(LOGIN_SETTINGS)
  what!: LoginSetting;

  @IsString()
  @MinLength(1)
  @MaxLength(20)
  value!: string;
}
class CompanyBody {
  @IsString()
  @MaxLength(20)
  provider!: string;
}
class CaptchaTryBody extends CompanyBody {
  @IsString()
  @MinLength(1)
  @MaxLength(4096)
  token!: string;
}

/** Super Admin > Aangan control > "Login and OTP" (Phase 10.3): each change needs a reason and a fresh authenticator check. */
@ApiTags('admin')
@Controller('admin/login')
@UseGuards(SessionGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class LoginSettingsController {
  constructor(private readonly login: LoginSettingsService) {}

  @Get()
  view(): Promise<LoginSettingsView> {
    return this.login.view();
  }

  @Post()
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  change(@CurrentMember() admin: AuthMember, @Body() { what, value, reason }: LoginChangeBody): Promise<void> {
    return this.login.change(admin, what, value, reason);
  }

  @Post('reset')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  reset(@CurrentMember() admin: AuthMember, @Body() { reason }: WhyBody): Promise<void> {
    return this.login.reset(admin, reason);
  }

  @Post('test-email')
  @Idempotent()
  @RateLimit('otpSend')
  testEmail(@CurrentMember() admin: AuthMember, @Body() { provider }: CompanyBody): Promise<{ to: string }> {
    return this.login.testEmail(admin, provider);
  }

  @Post('test-captcha')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  testCaptcha(@Body() { provider, token }: CaptchaTryBody): Promise<void> {
    return this.login.testCaptcha(provider, token);
  }
}
