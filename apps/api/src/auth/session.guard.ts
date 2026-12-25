import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  HttpStatus,
  Inject,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { setRequestMember } from '../common/request-context.js';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { AuthError } from './auth.errors.js';
import { type AuthMember, AuthService } from './auth.service.js';
import { buildCookie, cookieNames, readCookie } from './cookies.js';
import { TestPanelService } from './test-panel.service.js';

interface HttpRequest {
  headers: Record<string, string | string[] | undefined>;
  authMember?: AuthMember;
}
interface HttpResponse {
  append(name: string, value: string): void;
}

const NO_TOUCH = 'aangan:sessionNoTouch';
/** The route checks the login but is not "use" of it: it does not renew a sliding session (the live line). */
export const SessionNoTouch = () => SetMetadata(NO_TOUCH, true);

const ALLOW_LOCKED = 'aangan:allowLocked';
/** The route also works on the lock screen of Super Admin / staff. Only "log out"; everything else is refused while locked. */
export const AllowLocked = () => SetMetadata(ALLOW_LOCKED, true);

const NOT_FOR_TESTS = 'aangan:notForTests';
/** Not with a test account ("Switch panel"): it has no email, phone or authenticator, and it cannot be deleted. */
export const NotForTests = () => SetMetadata(NOT_FOR_TESTS, true);

/** Who this browser is: a member (`locked` = only the lock screen), or a test session that is over. */
type Look = { member: AuthMember; locked: boolean; testOver?: boolean };

/**
 * The website marks requests its screen sends by itself while nobody is there (30-second check, live refresh): like the
 * live line they are not "use", so they never keep the 30-minute lock of an admin away. The mark can only lock a login
 * sooner, never later, so it is safe to believe it.
 */
const isBackground = (req: HttpRequest) => req.headers['x-aangan-background'] === '1';

/**
 * Every protected route: the server checks the session on every request (V5-24: no trusting the browser).
 * A sliding session (Remember me) is renewed here, and its cookie with it. A locked login (Super Admin / staff, 30 minutes
 * without use) gets nothing but "locked". "Switch panel": the Super Admin's own login is checked first, then the test session.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly auth: AuthService,
    private readonly tests: TestPanelService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest<HttpRequest>();
    const marked = (key: string) => this.reflector.getAllAndOverride<boolean>(key, [context.getHandler(), context.getClass()]) === true;
    const look = await this.resolve(req, http.getResponse<HttpResponse>(), !marked(NO_TOUCH));
    if (!look) throw new AuthError('NOT_LOGGED_IN', HttpStatus.UNAUTHORIZED);
    if (look.locked && !marked(ALLOW_LOCKED)) throw new AuthError('LOCKED', HttpStatus.LOCKED);
    // What was meant for the test account is never done as Super Admin.
    if (look.testOver) throw new AuthError('TEST_OVER', HttpStatus.CONFLICT);
    const { member } = look;
    if (member.test && marked(NOT_FOR_TESTS)) throw new AuthError('TEST_ACCOUNT', HttpStatus.FORBIDDEN);
    req.authMember = member;
    setRequestMember(member.userId, member.role);
    return true;
  }

  /** The member of this request's session, or null. Renews a sliding session's cookie; removes a dead cookie. */
  async resolve(req: HttpRequest, res: HttpResponse, touch = true): Promise<Look | null> {
    const names = cookieNames(this.config);
    const cookies = typeof req.headers.cookie === 'string' ? req.headers.cookie : undefined;
    const token = readCookie(cookies, names.session);
    const testToken = readCookie(cookies, names.test);
    const noTest = () => testToken && res.append('Set-Cookie', buildCookie(this.config, names.test, '', 0));
    const found = token ? await this.auth.fromSessionToken(token, touch && !isBackground(req)) : null;
    if (!found || !token) {
      // An old or broken cookie is removed, so the browser stops sending it.
      if (token) res.append('Set-Cookie', buildCookie(this.config, names.session, '', 0));
      noTest();
      return null;
    }
    if (found.renewedMaxAge !== undefined) {
      res.append('Set-Cookie', buildCookie(this.config, names.session, token, found.renewedMaxAge));
    }
    if (found.locked || !testToken) return { member: found.member, locked: found.locked };
    const member = await this.tests.memberOf(testToken, found.member);
    if (member) return { member, locked: false };
    noTest();
    return { member: found.member, locked: false, testOver: true };
  }
}

/** The logged-in member of a route protected by SessionGuard. */
export const CurrentMember = createParamDecorator((_data: unknown, context: ExecutionContext): AuthMember => {
  const member = context.switchToHttp().getRequest<HttpRequest>().authMember;
  if (!member) throw new AuthError('NOT_LOGGED_IN', HttpStatus.UNAUTHORIZED);
  return member;
});
