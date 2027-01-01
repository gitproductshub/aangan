import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Logger, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiExcludeEndpoint, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Equals, IsBoolean, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { type AgreementKindName, type FeatureKey, type FeatureLook, REGISTER_ROLES, type RegisterRole, STAFF_DAYS, type SiteFeatureKey } from '@aangan/validation';
import { CaptchaService } from '../captcha/captcha.service.js';
import { CaptchaUnavailableError } from '../captcha/captcha.types.js';
import { LOCALES, type Locale } from '../common/locale.js';
import { OtpError } from '../otp/otp.errors.js';
import { CleanText, IsAanganEmail, IsCity, IsFullName, IsIndianMobile, IsInviteCode, IsOtpCode, IsTwoFactorCode, Trim } from '../common/validators.js';
import { keyedHash } from '../common/crypto.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { RateLimit } from '../rate-limit/rate-limit.js';
import type { AccountRole, AccountStatus } from '../generated/prisma/client.js';
import { type AuthMember, AuthService, isTwoFactorPending, type LoginResult, type TwoFactorPending } from './auth.service.js';
import { type LoginMethod, LoginMethodService } from './login-method.service.js';
import { buildCookie, cookieNames, DEVICE_COOKIE_SECONDS, readCookie } from './cookies.js';
import type { InviteOffer } from './demo-invite.js';
import type { DemoRole } from './demo-setting.service.js';
import { deviceKind, deviceLabel } from './device.js';
import { AllowLocked, CurrentMember, SessionGuard } from './session.guard.js';
import { AgreementRulesService } from '../agreements/agreement-rules.service.js';
import { FeaturesService } from '../features/features.service.js';
import { AuthError } from './auth.errors.js';
import { GOOGLE_FLOW_SECONDS, GoogleLoginError, GoogleOAuth } from './google-oauth.js';
import {
  openTicket,
  REGISTRATION_TICKET_MAX,
  REGISTRATION_TICKET_SECONDS,
  type RegistrationTicket,
  sealTicket,
} from './registration-ticket.js';
import { TWO_FACTOR_TICKET_MAX, TWO_FACTOR_TICKET_SECONDS } from './two-factor-ticket.js';
import { RegistrationService } from './registration.service.js';
import { maskEmail } from '../account/account.service.js';
import { EndsALook, LookService } from './look.service.js';
import { GateService } from '../watch/gate.service.js';
import { SupportRulesService } from '../support/support-rules.service.js';
import { NoticesService, type RunningNotice } from './notices.service.js';
import { TestPanelService } from './test-panel.service.js';

/** The Google login helper; null when the env has no Google keys (only possible on a developer machine). */
export const GOOGLE_OAUTH = Symbol('GOOGLE_OAUTH');

class EmailLoginBody {
  @Trim()
  @IsAanganEmail()
  email!: string;

  /** The 6-digit code from POST /otp/email/send with purpose "login". */
  @IsOtpCode()
  code!: string;

  @IsBoolean()
  rememberMe!: boolean;
}

class TwoFactorBody {
  /** The 6-digit authenticator code, or a 10-digit backup code. */
  @IsTwoFactorCode()
  code!: string;
}

class UnlockBody {
  /** Only the 6 digits of the authenticator app; no backup code (owner, 25/12/2026). */
  @IsOtpCode()
  code!: string;
}

class LockBody {
  /** The token of the "Aap nahi the?" link in the email. */
  @IsString()
  @MaxLength(400)
  token!: string;
}

class TwoFactorScreenResponse {
  /** null = no login is waiting for a code on this browser. */
  step!: 'verify' | 'setup' | null;
  /** Setup only: the key to type into the authenticator app, and the same as a QR code (SVG text). */
  secret?: string;
  qrSvg?: string;
}

class TwoFactorNeededResponse {
  twoFactor!: 'verify' | 'setup';
}

const ROLE_OF: Record<RegisterRole, 'CUSTOMER' | 'BROKER' | 'BUILDER' | 'DEVELOPER' | 'VENDOR'> = {
  customer: 'CUSTOMER',
  broker: 'BROKER',
  builder: 'BUILDER',
  developer: 'DEVELOPER',
  vendor: 'VENDOR',
};

class RegisterBody {
  /** One of the 5 member roles (Common p3); Super Admin / staff accounts are never made here. */
  @IsIn(REGISTER_ROLES)
  role!: RegisterRole;

  /** Both boxes ticked (V3-2): required, never pre-ticked. */
  @Equals(true)
  acceptTerms!: boolean;

  @Equals(true)
  acceptPrivacy!: boolean;

  /** The Terms / Privacy version shown to the person (recorded with the consent). */
  @IsString()
  @MaxLength(20)
  policyVersion!: string;

  @CleanText()
  @IsFullName()
  fullName!: string;

  /** 10 digits after +91. */
  @IsIndianMobile()
  phone!: string;

  @Trim()
  @IsAanganEmail()
  email!: string;

  @CleanText()
  @IsCity()
  city!: string;

  /** From POST /otp/email/verify (purpose "register"); not needed when the email came verified from login. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  emailProof?: string;

  /** Demo invite of Super Admin, when the person came with one. */
  @IsOptional()
  @IsInviteCode()
  inviteCode?: string;

  /** Of the member whose "Invite friends" link was opened. One that does not work is left out silently. */
  @IsOptional()
  @IsInviteCode()
  referralCode?: string;
}

class InviteBody {
  @IsInviteCode()
  code!: string;
}

class InviteResponse implements InviteOffer {
  role!: DemoRole;
  days!: number;
  /** An invite into the team of a company (Phase 6.4): which one, and as what. */
  team?: { company: string | null; role: string };
}

class RegisterCheckBody {
  @Trim()
  @IsAanganEmail()
  email!: string;

  /** 10 digits after +91, when typed already. */
  @IsOptional()
  @IsIndianMobile()
  phone?: string;

  /** From POST /otp/email/verify (purpose "register"); not needed when the email came verified from login. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  emailProof?: string;
}

class RegisterCheckResponse {
  emailTaken!: boolean;
  /** An account changed away from this email; it stays reserved for that account (owner rule 19 Dec). */
  emailReserved!: boolean;
  phoneTaken!: boolean;
}

class RegisterPrefillResponse {
  /** Email already verified at login (code or Google) for the next 15 minutes, or null. */
  email!: string | null;
}

class GoogleStartBody {
  /** Token from the captcha widget (empty when Super Admin has switched captcha off). Login needs it (V5-25). */
  @IsOptional()
  @IsString()
  @MaxLength(4096)
  captchaToken?: string;

  @IsBoolean()
  rememberMe!: boolean;

  /** Language of Google's own screen. */
  @IsOptional()
  @IsIn(LOCALES)
  locale?: Locale;
}

class GoogleStartResponse {
  /** Google's account chooser: the browser opens it. */
  url!: string;
}

class LoginOptionsResponse {
  method!: LoginMethod;
  /** Show "Continue with Google" + email login. */
  email!: boolean;
  /** Show +91 phone login. */
  phone!: boolean;
  /** Emergency switches of Super Admin (Phase 10.6): "Continue with Google" and new accounts. */
  google!: boolean;
  signup!: boolean;
}

class SessionResponse {
  /** The logged-in member, or null when nobody is logged in on this browser. */
  member!: MemberResponse | null;
  /** Super Admin / staff after 30 minutes without use: whose lock screen this is. Then `member` is null. */
  locked?: { fullName: string };
  /** "Known problem" for this member (Phase 9.10); only when there is one. */
  notices?: RunningNotice[];
}
type OffList = Partial<Record<FeatureKey | SiteFeatureKey, FeatureLook>>;

class MemberResponse {
  id!: string;
  fullName!: string;
  email!: string;
  role!: AccountRole;
  status!: AccountStatus;
  /** remembered = "Remember me"; browser = ends when the browser closes (max 1 day); admin = locked after 30 minutes without use, 12 hours at most. */
  sessionKind!: 'remembered' | 'browser' | 'admin';
  /** Running demo: days left and total days (V5-22), or null. */
  demo!: { daysLeft: number; totalDays: number } | null;
  /** Suspended for some days: when it opens by itself; null = no end, or not suspended. */
  suspendedUntil!: string | null;
  /** Records on one page of a list (V5-35). */
  rowsPerPage!: number;
  /** What a staff member may do (keys of STAFF_RIGHTS); empty for everybody else. */
  rights!: string[];
  /** His plan is in its last three days, and nothing is bought for after it: so many are left (V5-22; Phase 11.8). */
  planDaysLeft?: number;
  /** Only with "Switch panel": Super Admin is working as this test account. */
  test?: true;
  /** What Super Admin switched off for this member (Phase 10.5), also on the website, and what stands there instead; only when there is something. */
  off?: OffList;
  /** Kinds of agreement that Super Admin has off for new ones (Phase 10.8); only when there are some. */
  noNew?: AgreementKindName[];
  /** Staff: how many free days, or days on hold, he may give at most, when that is not 7 (Phase 10.10). */
  staffDays?: number;
  /** Staff look at this member's screens (Phase 9.6), until then. `private` = the book of a broker too (Phase 10.8). */
  look?: { until: string; private?: true };
  /** Only right after this login set two-step login up: the 10 backup codes, shown once. */
  backupCodes?: string[];
}

interface HttpRequest {
  headers: Record<string, string | string[] | undefined>;
  query?: Record<string, unknown>;
}
interface HttpResponse {
  append(name: string, value: string): void;
}
interface RedirectResponse extends HttpResponse {
  redirect(status: number, url: string): void;
}

function header(req: HttpRequest, name: string): string | undefined {
  const value = req.headers[name];
  return typeof value === 'string' ? value : undefined;
}

/**
 * One query value of Google's redirect, or undefined. Read by hand (no DTO): Google adds its own extra values
 * (scope, authuser, prompt, ...) that the strict body rules would refuse, and a browser must never land on raw JSON.
 */
function queryValue(req: HttpRequest, name: string, max: number): string | undefined {
  const value = req.query?.[name];
  return typeof value === 'string' && value.length > 0 && value.length <= max ? value : undefined;
}

/** The authenticator step of a half-done login is shown to the browser as { twoFactor: "verify" | "setup" }. */
type LoginResponse = MemberResponse | TwoFactorNeededResponse;

function toResponse(member: AuthMember): MemberResponse {
  return {
    id: member.userId,
    fullName: member.fullName,
    // A test account has none.
    email: member.test || member.house ? '' : member.look?.byRole === 'STAFF' ? maskEmail(member.email) : member.email,
    role: member.role,
    status: member.status,
    sessionKind: member.sessionKind,
    demo: member.demo,
    suspendedUntil: member.suspendedUntil?.toISOString() ?? null,
    rowsPerPage: member.rowsPerPage,
    rights: member.rights,
    ...(member.team ? { team: member.team } : {}),
    ...(typeof member.plan?.daysLeft === 'number' ? { planDaysLeft: member.plan.daysLeft } : {}),
    ...(member.test ? { test: true as const } : {}),
    ...(member.house ? { house: true as const } : {}),
    ...(member.look ? { look: { until: member.look.until.toISOString(), ...(member.look.private && { private: true as const }) } } : {}),
  };
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  private readonly logger = new Logger('GoogleLogin');

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly auth: AuthService,
    private readonly registration: RegistrationService,
    private readonly loginMethod: LoginMethodService,
    private readonly sessions: SessionGuard,
    private readonly tests: TestPanelService,
    private readonly looks: LookService,
    private readonly notices: NoticesService,
    private readonly captcha: CaptchaService,
    private readonly features: FeaturesService,
    private readonly agreements: AgreementRulesService,
    private readonly gate: GateService,
    private readonly support: SupportRulesService,
    @Inject(GOOGLE_OAUTH) private readonly google: GoogleOAuth | null,
  ) {}

  /**
   * Who is logged in on this browser, for screens that work both ways (always 200, so a logged-out visit shows no
   * error in the browser console; owner rule 16 Dec). Protected routes still answer 401 NOT_LOGGED_IN.
   */
  @Get('session')
  @ApiOkResponse({ type: SessionResponse })
  async session(@Req() req: HttpRequest, @Res({ passthrough: true }) res: HttpResponse): Promise<SessionResponse> {
    const look = await this.sessions.resolve(req, res);
    if (look?.locked) return { member: null, locked: { fullName: look.member.fullName } };
    if (!look) return { member: null };
    const notices = await this.notices.of(look.member);
    const { off: noNew } = await this.agreements.current();
    const { days } = look.member.role === 'STAFF' ? (await this.support.current()).staff : { days: STAFF_DAYS };
    const off = { ...this.features.offFor(look.member), ...this.features.siteOff() };
    return { member: { ...toResponse(look.member), ...(Object.keys(off).length > 0 && { off }), ...(noNew.length > 0 && { noNew }), ...(days !== STAFF_DAYS && { staffDays: days }) }, ...(notices.length > 0 && { notices }) };
  }

  /** The lock screen of Super Admin / staff: the authenticator code opens it; 5 wrong ones = logged out. Always 204 when open. */
  @Post('unlock')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RateLimit('login')
  async unlock(@Body() body: UnlockBody, @Req() req: HttpRequest, @Res({ passthrough: true }) res: HttpResponse): Promise<void> {
    const look = await this.sessions.resolve(req, res, false);
    if (!look) throw new AuthError('UNLOCK_ENDED', HttpStatus.UNAUTHORIZED);
    // Opened in another tab meanwhile: nothing to check.
    if (look.locked) await this.auth.unlock(look.member, body.code);
  }

  /** "Back to Super Admin": the test session ends; the Super Admin's own login goes on. */
  @Post('test/end')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(SessionGuard)
  async testEnd(@CurrentMember() member: AuthMember, @Res({ passthrough: true }) res: HttpResponse): Promise<void> {
    await this.tests.end(member);
    res.append('Set-Cookie', buildCookie(this.config, cookieNames(this.config).test, '', 0));
  }

  /** "Stop looking" (Phase 9.6), or its 15 minutes are over: he is himself again. */
  @Post('look/end')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(SessionGuard)
  @EndsALook()
  async lookEnd(@CurrentMember() member: AuthMember, @Res({ passthrough: true }) res: HttpResponse): Promise<void> {
    await this.looks.end(member);
    res.append('Set-Cookie', buildCookie(this.config, cookieNames(this.config).look, '', 0));
  }

  /** Which login ways the login screen shows (Super Admin "Login method", V5-27). Public. */
  @Get('login-options')
  @ApiOkResponse({ type: LoginOptionsResponse })
  async loginOptions(): Promise<LoginOptionsResponse> {
    const { google, signup } = this.gate.stopped();
    return { ...(await this.loginMethod.options()), google: !google, signup: !signup };
  }

  /** Login with the email code (V3-2, V4-10). Sets the httpOnly session cookie. No passwords anywhere. */
  @Post('login/email')
  @HttpCode(HttpStatus.OK)
  @RateLimit('login')
  @ApiOkResponse({ type: MemberResponse })
  async loginWithEmail(
    @Body() body: EmailLoginBody,
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: HttpResponse,
  ): Promise<LoginResponse> {
    const names = cookieNames(this.config);
    const cookies = header(req, 'cookie');
    const userAgent = header(req, 'user-agent');
    let result;
    try {
      result = await this.auth.loginWithEmail({
        email: body.email,
        code: body.code,
        rememberMe: body.rememberMe,
        previousSessionToken: readCookie(cookies, names.session),
        device: {
          token: readCookie(cookies, names.device),
          kind: deviceKind(userAgent, header(req, 'sec-ch-ua-mobile')),
          label: deviceLabel(userAgent),
        },
      });
    } catch (e) {
      // The code was right but no account uses this email: "Create account" opens Registration with it verified.
      if (e instanceof AuthError && e.code === 'ACCOUNT_NOT_FOUND') this.giveTicket(res, { email: body.email, via: 'email' });
      throw e;
    }
    return this.finishLogin(res, result);
  }

  /**
   * Google login, step 1 (V3-2, V4-10; Phase 1.6). After the security check (login needs it, V5-25) the server makes
   * a 10-minute flow cookie and answers with Google's address; the browser opens it.
   */
  @Post('google/start')
  @HttpCode(HttpStatus.OK)
  @RateLimit('login')
  @ApiOkResponse({ type: GoogleStartResponse })
  async googleStart(@Body() body: GoogleStartBody, @Res({ passthrough: true }) res: HttpResponse): Promise<GoogleStartResponse> {
    if (!this.google) throw new OtpError('SERVICE_UNAVAILABLE', HttpStatus.SERVICE_UNAVAILABLE);
    // "Login method" = phone only (V5-27): the login screen hides Google; a direct call is refused too.
    if (!(await this.loginMethod.options()).email) throw new AuthError('LOGIN_METHOD_OFF', HttpStatus.FORBIDDEN);
    let human: boolean;
    let reasons: string[];
    try {
      ({ human, reasons } = await this.captcha.verify(body.captchaToken));
    } catch (e) {
      if (e instanceof CaptchaUnavailableError) throw new OtpError('SERVICE_UNAVAILABLE', HttpStatus.SERVICE_UNAVAILABLE);
      throw e;
    }
    if (!human) throw new OtpError('CAPTCHA_FAILED', HttpStatus.BAD_REQUEST, { reasons });
    const flow = this.google.start(body.rememberMe, body.locale ?? 'en');
    res.append('Set-Cookie', buildCookie(this.config, cookieNames(this.config).googleFlow, flow.cookie, GOOGLE_FLOW_SECONDS));
    return { url: flow.url };
  }

  /**
   * Google login, step 2: Google sends the browser back here (the "Authorized redirect URI"). Logged in = to /app;
   * anything else = back to /login?google=<CODE>, and the login screen says what happened in the member's language.
   */
  @Get('google/callback')
  @RateLimit('login')
  @ApiExcludeEndpoint()
  async googleCallback(@Req() req: HttpRequest, @Res() res: RedirectResponse): Promise<void> {
    const names = cookieNames(this.config);
    const cookies = header(req, 'cookie');
    const flowCookie = readCookie(cookies, names.googleFlow);
    // The flow cookie works once: removed whatever happens.
    res.append('Set-Cookie', buildCookie(this.config, names.googleFlow, '', 0));
    if (!this.google) return res.redirect(HttpStatus.SEE_OTHER, '/login?google=GOOGLE_FAILED');
    if (this.gate.stopped().google) return res.redirect(HttpStatus.SEE_OTHER, '/login?google=GOOGLE_OFF');
    let identity: { subject: string; email: string } | undefined;
    try {
      identity = await this.google.finish({
        cookie: flowCookie,
        code: queryValue(req, 'code', 2048),
        state: queryValue(req, 'state', 200),
        error: queryValue(req, 'error', 200),
      });
      const userAgent = header(req, 'user-agent');
      const result = await this.auth.loginWithGoogle({
        subject: identity.subject,
        email: identity.email,
        rememberMe: this.google.rememberMe(flowCookie) ?? false,
        previousSessionToken: readCookie(cookies, names.session),
        device: {
          token: readCookie(cookies, names.device),
          kind: deviceKind(userAgent, header(req, 'sec-ch-ua-mobile')),
          label: deviceLabel(userAgent),
        },
      });
      this.finishLogin(res, result);
      // Half done (authenticator step): the login screen asks for the code.
      return res.redirect(HttpStatus.SEE_OTHER, isTwoFactorPending(result) ? '/login?step=2fa' : '/app');
    } catch (e) {
      const code = e instanceof GoogleLoginError || e instanceof AuthError ? e.code : 'GOOGLE_FAILED';
      if (code === 'ACCOUNT_NOT_FOUND' && identity) {
        this.giveTicket(res, {
          email: identity.email,
          via: 'google',
          googleSubjectHash: keyedHash(this.config.hashSecret, 'google-sub', identity.subject),
        });
      }
      // The reason only (never a code, token or email) so a broken setting can be found in the Render log.
      if (e instanceof GoogleLoginError && code === 'GOOGLE_FAILED') this.logger.warn(`Google login failed: ${e.message}`);
      else if (!(e instanceof GoogleLoginError || e instanceof AuthError)) {
        this.logger.error(`Google login error: ${e instanceof Error ? e.name : 'unknown'}`);
      }
      return res.redirect(HttpStatus.SEE_OTHER, `/login?google=${code}`);
    }
  }

  /**
   * Registration screen start: the email a login just proved without an account (15 minutes), so the screen shows it
   * already verified (owner rule 16 Dec). Always 200; { email: null } when there is none.
   */
  @Get('register/prefill')
  @ApiOkResponse({ type: RegisterPrefillResponse })
  registerPrefill(@Req() req: HttpRequest): RegisterPrefillResponse {
    const ticket = this.ticket(req);
    return { email: ticket?.email ?? null };
  }

  /**
   * Registration left or cleared (Cancel, or the card cleared after a while, owner 16 Dec): the email proven at login
   * is forgotten in this browser. Always 204.
   */
  @Post('register/forget')
  @HttpCode(HttpStatus.NO_CONTENT)
  registerForget(@Res({ passthrough: true }) res: HttpResponse): void {
    res.append('Set-Cookie', buildCookie(this.config, cookieNames(this.config).registration, '', 0));
  }

  /**
   * Registration screen, early check (owner, 16 Dec): once the email is verified, does this email or number already
   * have an account? Only for a proven email (code proof or login ticket), so strangers' data cannot be tested.
   */
  @Post('register/check')
  @HttpCode(HttpStatus.OK)
  @RateLimit('login')
  @ApiOkResponse({ type: RegisterCheckResponse })
  registerCheck(@Body() body: RegisterCheckBody, @Req() req: HttpRequest): Promise<RegisterCheckResponse> {
    return this.registration.check({ email: body.email, phone: body.phone, emailProof: body.emailProof, ticket: this.ticket(req) });
  }

  /** Demo invite (P1 Demo): which role and how many days this code gives. A wrong or old code: only "does not work". */
  @Post('invite')
  @HttpCode(HttpStatus.OK)
  @RateLimit('login')
  @ApiOkResponse({ type: InviteResponse })
  invite(@Body() body: InviteBody): Promise<InviteOffer> {
    return this.registration.invite(body.code);
  }

  /**
   * Registration (V3-2, Common p3, V5-20, V5-21; Phase 1.7): role + consent + details + verified email in one request.
   * Makes the account and logs in (session cookie). The security check ran before the email code (or the login).
   */
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @RateLimit('login')
  @ApiOkResponse({ type: MemberResponse })
  async register(
    @Body() body: RegisterBody,
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: HttpResponse,
  ): Promise<LoginResponse> {
    const names = cookieNames(this.config);
    const cookies = header(req, 'cookie');
    const userAgent = header(req, 'user-agent');
    const result = await this.registration.register({
      role: ROLE_OF[body.role],
      policyVersion: body.policyVersion,
      fullName: body.fullName,
      phone: body.phone,
      email: body.email,
      city: body.city,
      emailProof: body.emailProof,
      inviteCode: body.inviteCode,
      referralCode: body.referralCode,
      ticket: this.ticket(req),
      previousSessionToken: readCookie(cookies, names.session),
      device: {
        token: readCookie(cookies, names.device),
        kind: deviceKind(userAgent, header(req, 'sec-ch-ua-mobile')),
        label: deviceLabel(userAgent),
      },
    });
    res.append('Set-Cookie', buildCookie(this.config, names.registration, '', 0));
    return this.finishLogin(res, result);
  }

  /** Authenticator step of a login (Phase 1.10): what to show. Always 200; step null = nothing is waiting. */
  @Get('2fa')
  @ApiOkResponse({ type: TwoFactorScreenResponse })
  async twoFactorScreen(@Req() req: HttpRequest): Promise<TwoFactorScreenResponse> {
    const screen = await this.auth.twoFactorScreen(this.twoFactorCookie(req));
    return screen ?? { step: null };
  }

  /**
   * Authenticator step of a login: the 6-digit code (or a backup code). Right = logged in (session cookie). When this
   * login set the authenticator up, the answer also holds the backup codes (shown once).
   */
  @Post('2fa/complete')
  @HttpCode(HttpStatus.OK)
  @RateLimit('login')
  @ApiOkResponse({ type: MemberResponse })
  async twoFactorComplete(
    @Body() body: TwoFactorBody,
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: HttpResponse,
  ): Promise<LoginResponse> {
    return this.finishLogin(res, await this.auth.completeTwoFactor(this.twoFactorCookie(req), body.code));
  }

  /** The member leaves the authenticator step (Cancel): the half-done login is forgotten. Always 204. */
  @Post('2fa/cancel')
  @HttpCode(HttpStatus.NO_CONTENT)
  twoFactorCancel(@Res({ passthrough: true }) res: HttpResponse): void {
    res.append('Set-Cookie', buildCookie(this.config, cookieNames(this.config).twoFactor, '', 0));
  }

  /** "Aap nahi the?" link of the new-device email (V5-23): locks the account at once. Token only, no login needed. */
  @Post('lock')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RateLimit('login')
  async lock(@Body() body: LockBody): Promise<void> {
    await this.auth.lockAccount(body.token);
  }

  /** Who is logged in (401 NOT_LOGGED_IN when nobody). */
  @Get('me')
  @UseGuards(SessionGuard)
  @ApiOkResponse({ type: MemberResponse })
  me(@CurrentMember() member: AuthMember): MemberResponse {
    return toResponse(member);
  }

  /** Logs out this device: the session ends on the server and the cookie is removed. */
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(SessionGuard)
  @AllowLocked()
  @EndsALook()
  async logout(@CurrentMember() member: AuthMember, @Res({ passthrough: true }) res: HttpResponse): Promise<void> {
    const names = cookieNames(this.config);
    // "Log out" on the screens he looks at: only the looking ends, not his own login.
    if (member.look) {
      await this.looks.end(member);
      res.append('Set-Cookie', buildCookie(this.config, names.look, '', 0));
      return;
    }
    await this.auth.logout(member);
    for (const name of [names.session, names.test]) res.append('Set-Cookie', buildCookie(this.config, name, '', 0));
  }

  /** Cookies of a finished login, or the half-done login cookie when the authenticator step is next. */
  private finishLogin(res: HttpResponse, result: LoginResult | TwoFactorPending): LoginResponse {
    const names = cookieNames(this.config);
    if (isTwoFactorPending(result)) {
      res.append('Set-Cookie', buildCookie(this.config, names.twoFactor, result.twoFactor.ticket, TWO_FACTOR_TICKET_SECONDS));
      return { twoFactor: result.twoFactor.step };
    }
    res.append('Set-Cookie', buildCookie(this.config, names.twoFactor, '', 0));
    res.append('Set-Cookie', buildCookie(this.config, names.device, result.deviceToken, DEVICE_COOKIE_SECONDS));
    res.append('Set-Cookie', buildCookie(this.config, names.session, result.sessionToken, result.cookieMaxAge));
    return { ...toResponse(result.member), ...(result.backupCodes ? { backupCodes: result.backupCodes } : {}) };
  }

  private twoFactorCookie(req: HttpRequest): string | undefined {
    return readCookie(header(req, 'cookie'), cookieNames(this.config).twoFactor, TWO_FACTOR_TICKET_MAX);
  }

  private ticket(req: HttpRequest): RegistrationTicket | null {
    const sealed = readCookie(header(req, 'cookie'), cookieNames(this.config).registration, REGISTRATION_TICKET_MAX);
    return openTicket(this.config.hashSecret, sealed);
  }

  private giveTicket(res: HttpResponse, ticket: RegistrationTicket): void {
    const sealed = sealTicket(this.config.hashSecret, ticket);
    res.append('Set-Cookie', buildCookie(this.config, cookieNames(this.config).registration, sealed, REGISTRATION_TICKET_SECONDS));
  }
}
