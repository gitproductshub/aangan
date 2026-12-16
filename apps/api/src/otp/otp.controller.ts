import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { isDisposableEmail } from '../common/email.js';
import { IsAanganEmail, IsOtpCode, Trim } from '../common/validators.js';
import { CaptchaService } from '../captcha/captcha.service.js';
import { type CaptchaCheck, CaptchaUnavailableError } from '../captcha/captcha.types.js';
import { LOCALES, type Locale } from '../common/locale.js';
import type { OtpPurpose } from '../generated/prisma/client.js';
import { RateLimit } from '../rate-limit/rate-limit.js';
import { OtpError } from './otp.errors.js';
import { OtpService } from './otp.service.js';

const PURPOSES = { login: 'LOGIN', register: 'REGISTER', account_delete: 'ACCOUNT_DELETE' } as const satisfies Record<
  string,
  OtpPurpose
>;
type PurposeName = keyof typeof PURPOSES;

class SendEmailOtpBody {
  @Trim()
  @IsAanganEmail()
  email!: string;

  @IsIn(Object.keys(PURPOSES))
  purpose!: PurposeName;

  @IsOptional()
  @IsIn(LOCALES)
  locale?: Locale;

  /** Token from the captcha widget (empty when Super Admin has switched captcha off). */
  @IsOptional()
  @IsString()
  @MaxLength(4096)
  captchaToken?: string;
}

class VerifyEmailOtpBody {
  @Trim()
  @IsAanganEmail()
  email!: string;

  @IsIn(Object.keys(PURPOSES))
  purpose!: PurposeName;

  @IsOtpCode()
  code!: string;
}

class SendResponse {
  resendAfterSeconds!: number;
  expiresInSeconds!: number;
}

class VerifyResponse {
  /** One-time proof for the next step (login / registration), valid 10 minutes. */
  proof!: string;
}

@ApiTags('otp')
@Controller('otp/email')
export class OtpController {
  constructor(
    private readonly otp: OtpService,
    private readonly captcha: CaptchaService,
  ) {}

  /** Sends a 6-digit code to the email (after the captcha). Limits: 30 s between codes, 5 per hour. */
  @Post('send')
  @HttpCode(HttpStatus.OK)
  @RateLimit('otpSend')
  @ApiOkResponse({ type: SendResponse })
  async send(@Body() body: SendEmailOtpBody): Promise<SendResponse> {
    let check: CaptchaCheck;
    try {
      check = await this.captcha.verify(body.captchaToken);
    } catch (e) {
      if (e instanceof CaptchaUnavailableError) throw new OtpError('SERVICE_UNAVAILABLE', HttpStatus.SERVICE_UNAVAILABLE);
      throw e;
    }
    if (!check.human) throw new OtpError('CAPTCHA_FAILED', HttpStatus.BAD_REQUEST, { reasons: check.reasons });
    // Temporary / disposable addresses never get a code (V5-21 demo abuse), whatever the purpose.
    if (isDisposableEmail(body.email)) throw new OtpError('EMAIL_DISPOSABLE', HttpStatus.BAD_REQUEST);
    return this.otp.sendEmail({ email: body.email, purpose: PURPOSES[body.purpose], locale: body.locale ?? 'en' });
  }

  /** Checks the code. 5 wrong codes lock this email for 15 minutes. */
  @Post('verify')
  @HttpCode(HttpStatus.OK)
  @RateLimit('otpVerify')
  @ApiOkResponse({ type: VerifyResponse })
  verify(@Body() body: VerifyEmailOtpBody): Promise<VerifyResponse> {
    return this.otp.verifyEmail({ email: body.email, purpose: PURPOSES[body.purpose], code: body.code });
  }
}
