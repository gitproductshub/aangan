import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean, IsEmail, Matches, MaxLength } from 'class-validator';
import { APP_CONFIG, type AppConfig } from '../config.js';
import type { AccountRole, AccountStatus } from '../generated/prisma/client.js';
import { type AuthMember, AuthService } from './auth.service.js';
import { type LoginMethod, LoginMethodService } from './login-method.service.js';
import { buildCookie, cookieNames, DEVICE_COOKIE_SECONDS, readCookie } from './cookies.js';
import { deviceKind, deviceLabel } from './device.js';
import { CurrentMember, SessionGuard } from './session.guard.js';

class EmailLoginBody {
  @IsEmail({}, { message: 'email' })
  @MaxLength(254)
  email!: string;

  /** The 6-digit code from POST /otp/email/send with purpose "login". */
  @Matches(/^\d{6}$/)
  code!: string;

  @IsBoolean()
  rememberMe!: boolean;
}

class LoginOptionsResponse {
  method!: LoginMethod;
  /** Show "Continue with Google" + email login. */
  email!: boolean;
  /** Show +91 phone login. */
  phone!: boolean;
}

class SessionResponse {
  /** The logged-in member, or null when nobody is logged in on this browser. */
  member!: MemberResponse | null;
}

class MemberResponse {
  id!: string;
  fullName!: string;
  role!: AccountRole;
  status!: AccountStatus;
  /** remembered = "Remember me"; browser = ends when the browser closes (max 1 day); admin = 30 min idle. */
  sessionKind!: 'remembered' | 'browser' | 'admin';
}

interface HttpRequest {
  headers: Record<string, string | string[] | undefined>;
}
interface HttpResponse {
  append(name: string, value: string): void;
}

function header(req: HttpRequest, name: string): string | undefined {
  const value = req.headers[name];
  return typeof value === 'string' ? value : undefined;
}

function toResponse(member: AuthMember): MemberResponse {
  return {
    id: member.userId,
    fullName: member.fullName,
    role: member.role,
    status: member.status,
    sessionKind: member.sessionKind,
  };
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly auth: AuthService,
    private readonly loginMethod: LoginMethodService,
    private readonly sessions: SessionGuard,
  ) {}

  /**
   * Who is logged in on this browser, for screens that work both ways (always 200, so a logged-out visit shows no
   * error in the browser console; owner rule 16 Dec). Protected routes still answer 401 NOT_LOGGED_IN.
   */
  @Get('session')
  @ApiOkResponse({ type: SessionResponse })
  async session(@Req() req: HttpRequest, @Res({ passthrough: true }) res: HttpResponse): Promise<SessionResponse> {
    const member = await this.sessions.resolve(req, res);
    return { member: member ? toResponse(member) : null };
  }

  /** Which login ways the login screen shows (Super Admin "Login method", V5-27). Public. */
  @Get('login-options')
  @ApiOkResponse({ type: LoginOptionsResponse })
  loginOptions(): Promise<LoginOptionsResponse> {
    return this.loginMethod.options();
  }

  /** Login with the email code (V3-2, V4-10). Sets the httpOnly session cookie. No passwords anywhere. */
  @Post('login/email')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  @ApiOkResponse({ type: MemberResponse })
  async loginWithEmail(
    @Body() body: EmailLoginBody,
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: HttpResponse,
  ): Promise<MemberResponse> {
    const names = cookieNames(this.config);
    const cookies = header(req, 'cookie');
    const userAgent = header(req, 'user-agent');
    const result = await this.auth.loginWithEmail({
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
    res.append('Set-Cookie', buildCookie(this.config, names.device, result.deviceToken, DEVICE_COOKIE_SECONDS));
    res.append('Set-Cookie', buildCookie(this.config, names.session, result.sessionToken, result.cookieMaxAge));
    return toResponse(result.member);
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
  async logout(@CurrentMember() member: AuthMember, @Res({ passthrough: true }) res: HttpResponse): Promise<void> {
    await this.auth.logout(member);
    res.append('Set-Cookie', buildCookie(this.config, cookieNames(this.config).session, '', 0));
  }
}
