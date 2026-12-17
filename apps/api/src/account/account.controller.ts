import { Body, Controller, Get, HttpCode, HttpStatus, Post, Res, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Equals, IsString, MaxLength } from 'class-validator';
import { IsOtpCode } from '../common/validators.js';
import { POLICY_VERSION } from '@aangan/validation';
import { buildCookie, cookieNames } from '../auth/cookies.js';
import type { AuthMember } from '../auth/auth.service.js';
import { CurrentMember, SessionGuard } from '../auth/session.guard.js';
import { CleanText, IsAanganEmail, IsCity, IsFullName, IsIndianMobile, Trim } from '../common/validators.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { RateLimit } from '../rate-limit/rate-limit.js';
import { Inject } from '@nestjs/common';
import { AccountService, type DeviceView, type ProfileView } from './account.service.js';

class ProfileBody {
  @CleanText()
  @IsFullName()
  fullName!: string;

  @CleanText()
  @IsCity()
  city!: string;
}

class ConsentBody {
  @Equals(true)
  acceptTerms!: boolean;

  @Equals(true)
  acceptPrivacy!: boolean;

  @IsString()
  @MaxLength(20)
  policyVersion!: string;
}

class DeleteBody {
  /** 10 digits after +91. */
  @IsIndianMobile()
  phone!: string;

  @Trim()
  @IsAanganEmail()
  email!: string;

  /** From POST /otp/email/verify (purpose "account_delete"). */
  @IsString()
  @MaxLength(100)
  proof!: string;
}

class TwoFactorEnableBody {
  /** From POST /account/2fa/start. */
  @IsString()
  @MaxLength(600)
  pending!: string;

  @IsOtpCode()
  code!: string;
}

class TwoFactorCodeBody {
  @IsOtpCode()
  code!: string;
}

class TwoFactorStartResponse {
  secret!: string;
  qrSvg!: string;
  pending!: string;
}

class ProfileResponse implements ProfileView {
  fullName!: string;
  email!: string;
  city!: string | null;
  phoneMasked!: string | null;
  dataRequestOpen!: boolean;
  twoFactor!: { enabled: boolean; forced: boolean };
}

class DeviceResponse implements DeviceView {
  id!: string;
  kind!: 'PHONE' | 'COMPUTER';
  label!: string;
  lastSeenAt!: string;
  current!: boolean;
}

class ConsentResponse {
  /** The member agreed to the Terms and Privacy Policy version that is live now. */
  current!: boolean;
  policyVersion!: string;
}

interface HttpResponse {
  append(name: string, value: string): void;
}

@ApiTags('account')
@Controller('account')
@UseGuards(SessionGuard)
export class AccountController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly account: AccountService,
  ) {}

  @Get('profile')
  @ApiOkResponse({ type: ProfileResponse })
  profile(@CurrentMember() member: AuthMember): Promise<ProfileView> {
    return this.account.profile(member);
  }

  @Post('profile')
  @HttpCode(HttpStatus.NO_CONTENT)
  async updateProfile(@CurrentMember() member: AuthMember, @Body() body: ProfileBody): Promise<void> {
    await this.account.updateProfile(member, body);
  }

  @Get('devices')
  @ApiOkResponse({ type: [DeviceResponse] })
  devices(@CurrentMember() member: AuthMember): Promise<DeviceView[]> {
    return this.account.devices(member);
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logoutAll(@CurrentMember() member: AuthMember, @Res({ passthrough: true }) res: HttpResponse): Promise<void> {
    await this.account.logoutAll(member);
    res.append('Set-Cookie', buildCookie(this.config, cookieNames(this.config).session, '', 0));
  }

  @Post('data-request')
  @HttpCode(HttpStatus.NO_CONTENT)
  async dataRequest(@CurrentMember() member: AuthMember): Promise<void> {
    await this.account.requestDataExport(member);
  }

  @Post('2fa/start')
  @HttpCode(HttpStatus.OK)
  @RateLimit('login')
  @ApiOkResponse({ type: TwoFactorStartResponse })
  twoFactorStart(@CurrentMember() member: AuthMember): Promise<TwoFactorStartResponse> {
    return this.account.twoFactorStart(member);
  }

  @Post('2fa/enable')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RateLimit('login')
  async twoFactorEnable(@CurrentMember() member: AuthMember, @Body() body: TwoFactorEnableBody): Promise<void> {
    await this.account.twoFactorEnable(member, body.pending, body.code);
  }

  @Post('2fa/disable')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RateLimit('login')
  async twoFactorDisable(@CurrentMember() member: AuthMember, @Body() body: TwoFactorCodeBody): Promise<void> {
    await this.account.twoFactorDisable(member, body.code);
  }

  @Get('consent')
  @ApiOkResponse({ type: ConsentResponse })
  async consent(@CurrentMember() member: AuthMember): Promise<ConsentResponse> {
    return { current: await this.account.consentIsCurrent(member.userId, member.role), policyVersion: POLICY_VERSION };
  }

  @Post('consent')
  @HttpCode(HttpStatus.NO_CONTENT)
  async acceptConsent(@CurrentMember() member: AuthMember, @Body() body: ConsentBody): Promise<void> {
    await this.account.acceptPolicy(member, body.policyVersion);
  }

  @Post('delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RateLimit('otpVerify')
  async delete(
    @CurrentMember() member: AuthMember,
    @Body() body: DeleteBody,
    @Res({ passthrough: true }) res: HttpResponse,
  ): Promise<void> {
    await this.account.deleteAccount(member, body);
    res.append('Set-Cookie', buildCookie(this.config, cookieNames(this.config).session, '', 0));
  }
}
