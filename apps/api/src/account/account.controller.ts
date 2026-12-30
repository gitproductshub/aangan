import { Body, Controller, Get, HttpCode, HttpStatus, Post, Res, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Equals, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { LOCALES, type Locale } from '../common/locale.js';
import { IsOtpCode, IsTwoFactorCode } from '../common/validators.js';
import { PAGE_SIZES } from '@aangan/validation';
import { buildCookie, cookieNames } from '../auth/cookies.js';
import type { AuthMember } from '../auth/auth.service.js';
import { ForALook } from '../auth/look.service.js';
import { CurrentMember, NotForTests, SessionGuard } from '../auth/session.guard.js';
import { CleanRera, CleanText, IsAanganEmail, IsCity, IsFullName, IsIndianMobile, IsRera, Trim } from '../common/validators.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { Idempotent } from '../idempotency/idempotency.interceptor.js';
import { RateLimit } from '../rate-limit/rate-limit.js';
import { Inject } from '@nestjs/common';
import { PhoneChangeService, type PhoneChangeState } from './phone-change.service.js';
import { ReraService, type ReraState } from './rera.service.js';
import { type DataSection, MyDataService } from './my-data.service.js';
import { AccountService, type DeviceView, type ProfileView } from './account.service.js';

class ProfileBody {
  @CleanText()
  @IsFullName()
  fullName!: string;

  @CleanText()
  @IsCity()
  city!: string;
}

class RowsPerPageBody {
  @IsIn(PAGE_SIZES)
  rows!: number;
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

class PhoneChangeBody {
  /** 10 digits after +91. */
  @IsIndianMobile()
  phone!: string;
}

class ReraBody {
  @CleanRera()
  @IsRera()
  number!: string;
}

class ReraStateResponse implements ReraState {
  verified!: string | null;
  waiting!: string | null;
  refused!: { number: string; reason: string } | null;
}

class PhoneChangeStateResponse implements PhoneChangeState {
  waiting!: string | null;
  refused!: string | null;
  nextAt!: string | null;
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

/** Only the 6 digits of the authenticator app. */
class AuthenticatorCodeBody {
  @IsOtpCode()
  code!: string;
}

/** The authenticator app's code, or a 10-digit backup code. */
class TwoFactorCodeBody {
  @IsTwoFactorCode()
  code!: string;
}

class EmailChangeLocaleBody {
  @IsOptional()
  @IsIn(LOCALES)
  locale?: Locale;
}

class EmailChangeCodeBody {
  @IsOtpCode()
  code!: string;
}

class EmailChangeNewBody {
  /** The new email (any real email; temporary addresses refused). */
  @Trim()
  @IsAanganEmail()
  email!: string;

  /** From POST /account/email/verify-old. */
  @IsString()
  @MaxLength(100)
  oldProof!: string;

  @IsOptional()
  @IsIn(LOCALES)
  locale?: Locale;
}

class EmailChangeConfirmBody {
  @Trim()
  @IsAanganEmail()
  email!: string;

  @IsString()
  @MaxLength(100)
  oldProof!: string;

  @IsOtpCode()
  code!: string;
}

class CodeSentResponse {
  resendAfterSeconds!: number;
  expiresInSeconds!: number;
}

class OldProofResponse {
  /** Valid 10 minutes, for step 2 (new email). */
  oldProof!: string;
}

class EmailChangedResponse {
  email!: string;
}

class TwoFactorStartResponse {
  secret!: string;
  qrSvg!: string;
  pending!: string;
}

class BackupCodesResponse {
  /** 10 one-time codes, 10 digits each; shown now and never again. */
  backupCodes!: string[];
}

class ProfileResponse implements ProfileView {
  fullName!: string;
  email!: string;
  city!: string | null;
  phoneMasked!: string | null;
  phoneChange!: PhoneChangeStateResponse;
  rera!: ReraStateResponse | null;
  dataRequestOpen!: boolean;
  dataReadyUntil!: string | null;
  twoFactor!: { enabled: boolean; forced: boolean; backupCodesLeft: number };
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
  /** Never agreed to any version: an account that Super Admin made (Phase 10.7). */
  first!: boolean;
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
    private readonly phoneChange: PhoneChangeService,
    private readonly rera: ReraService,
    private readonly data: MyDataService,
  ) {}

  @Get('profile')
  @ApiOkResponse({ type: ProfileResponse })
  profile(@CurrentMember() member: AuthMember): Promise<ProfileView> {
    return this.account.profile(member);
  }

  @Post('profile')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async updateProfile(@CurrentMember() member: AuthMember, @Body() body: ProfileBody): Promise<void> {
    await this.account.updateProfile(member, body);
  }

  /** Records on one page of a list, remembered for this member on every device (V5-35). */
  @Post('rows-per-page')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async rowsPerPage(@CurrentMember() member: AuthMember, @Body() body: RowsPerPageBody): Promise<void> {
    await this.account.saveRowsPerPage(member, body.rows);
  }

  @Get('devices')
  @ApiOkResponse({ type: [DeviceResponse] })
  devices(@CurrentMember() member: AuthMember): Promise<DeviceView[]> {
    return this.account.devices(member);
  }

  @Post('logout-all')
  @NotForTests()
  @HttpCode(HttpStatus.NO_CONTENT)
  async logoutAll(@CurrentMember() member: AuthMember, @Res({ passthrough: true }) res: HttpResponse): Promise<void> {
    await this.account.logoutAll(member);
    res.append('Set-Cookie', buildCookie(this.config, cookieNames(this.config).session, '', 0));
  }

  @Post('data-request')
  @NotForTests()
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async dataRequest(@CurrentMember() member: AuthMember): Promise<void> {
    await this.account.requestDataExport(member);
  }

  /** The copy of his own data, once Super Admin made it ready. A GET, so the answer is never kept beside an idempotency key; not for a look. */
  @Get('data-copy')
  @NotForTests()
  @RateLimit('otpVerify')
  dataCopy(@CurrentMember() member: AuthMember): Promise<{ sections: DataSection[] }> {
    return this.data.download(member);
  }

  @Post('2fa/start')
  @NotForTests()
  @HttpCode(HttpStatus.OK)
  @RateLimit('login')
  @ApiOkResponse({ type: TwoFactorStartResponse })
  twoFactorStart(@CurrentMember() member: AuthMember): Promise<TwoFactorStartResponse> {
    return this.account.twoFactorStart(member);
  }

  /** New phone: a code of the old authenticator (or a backup code) gives a new key; then 2fa/enable with its first code. */
  @Post('2fa/replace')
  @NotForTests()
  @HttpCode(HttpStatus.OK)
  @RateLimit('login')
  @ApiOkResponse({ type: TwoFactorStartResponse })
  twoFactorReplace(@CurrentMember() member: AuthMember, @Body() body: TwoFactorCodeBody): Promise<TwoFactorStartResponse> {
    return this.account.twoFactorReplace(member, body.code);
  }

  @Post('2fa/enable')
  @NotForTests()
  @HttpCode(HttpStatus.OK)
  @RateLimit('login')
  @ApiOkResponse({ type: BackupCodesResponse })
  twoFactorEnable(@CurrentMember() member: AuthMember, @Body() body: TwoFactorEnableBody): Promise<BackupCodesResponse> {
    return this.account.twoFactorEnable(member, body.pending, body.code);
  }

  /** New backup codes; the old ones stop working. */
  @Post('2fa/backup-codes')
  @NotForTests()
  @HttpCode(HttpStatus.OK)
  @RateLimit('login')
  @ApiOkResponse({ type: BackupCodesResponse })
  twoFactorBackupCodes(@CurrentMember() member: AuthMember, @Body() body: AuthenticatorCodeBody): Promise<BackupCodesResponse> {
    return this.account.twoFactorBackupCodes(member, body.code);
  }

  @Post('2fa/disable')
  @NotForTests()
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  @RateLimit('login')
  async twoFactorDisable(@CurrentMember() member: AuthMember, @Body() body: TwoFactorCodeBody): Promise<void> {
    await this.account.twoFactorDisable(member, body.code);
  }

  @Get('consent')
  @ApiOkResponse({ type: ConsentResponse })
  @ForALook()
  consent(@CurrentMember() member: AuthMember): Promise<ConsentResponse> {
    return this.account.consent(member);
  }

  @Post('consent')
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async acceptConsent(@CurrentMember() member: AuthMember, @Body() body: ConsentBody): Promise<void> {
    await this.account.acceptPolicy(member, body.policyVersion);
  }

  /** Email change step 1 (V5-24): a code to the current email. */
  @Post('email/send-old')
  @NotForTests()
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  @RateLimit('otpSend')
  @ApiOkResponse({ type: CodeSentResponse })
  emailSendOld(@CurrentMember() member: AuthMember, @Body() body: EmailChangeLocaleBody): Promise<CodeSentResponse> {
    return this.account.emailChangeSendOld(member, body.locale ?? 'en');
  }

  @Post('email/verify-old')
  @NotForTests()
  @HttpCode(HttpStatus.OK)
  @RateLimit('otpVerify')
  @ApiOkResponse({ type: OldProofResponse })
  emailVerifyOld(@CurrentMember() member: AuthMember, @Body() body: EmailChangeCodeBody): Promise<OldProofResponse> {
    return this.account.emailChangeVerifyOld(member, body.code);
  }

  /** Email change step 2: a code to the new email (only after step 1). */
  @Post('email/send-new')
  @NotForTests()
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  @RateLimit('otpSend')
  @ApiOkResponse({ type: CodeSentResponse })
  emailSendNew(@CurrentMember() member: AuthMember, @Body() body: EmailChangeNewBody): Promise<CodeSentResponse> {
    return this.account.emailChangeSendNew(member, { email: body.email, oldProof: body.oldProof, locale: body.locale ?? 'en' });
  }

  /** The new email's code: the email changes, the old email gets "Not you? Lock". */
  @Post('email/confirm')
  @NotForTests()
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  @RateLimit('otpVerify')
  @ApiOkResponse({ type: EmailChangedResponse })
  emailConfirm(@CurrentMember() member: AuthMember, @Body() body: EmailChangeConfirmBody): Promise<EmailChangedResponse> {
    return this.account.emailChangeConfirm(member, body);
  }

  /** Another phone number: a request that Super Admin or staff decides (owner, 18 Dec 2026). */
  @Post('phone/ask')
  @NotForTests()
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  @RateLimit('otpVerify')
  async phoneAsk(@CurrentMember() member: AuthMember, @Body() body: PhoneChangeBody): Promise<void> {
    await this.phoneChange.ask(member, body.phone);
  }

  @Post('phone/take-back')
  @NotForTests()
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async phoneTakeBack(@CurrentMember() member: AuthMember): Promise<void> {
    await this.phoneChange.takeBack(member);
  }

  /** RERA number of a builder / developer (P2, P3 Company; Phase 2.6): checked by Aangan before the badge. */
  @Post('rera/ask')
  @NotForTests()
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  @RateLimit('otpVerify')
  async reraAsk(@CurrentMember() member: AuthMember, @Body() body: ReraBody): Promise<void> {
    await this.rera.ask(member, body.number);
  }

  @Post('rera/take-back')
  @NotForTests()
  @Idempotent()
  @HttpCode(HttpStatus.NO_CONTENT)
  async reraTakeBack(@CurrentMember() member: AuthMember): Promise<void> {
    await this.rera.takeBack(member);
  }

  @Post('delete')
  @NotForTests()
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
