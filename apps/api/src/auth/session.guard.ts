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

/**
 * The website marks requests its screen sends by itself while nobody is there (30-second check, live refresh): like the
 * live line they are not "use", so they never keep an admin's 30-minute idle logout away. The mark can only make a login
 * end sooner, never later, so it is safe to believe it.
 */
const isBackground = (req: HttpRequest) => req.headers['x-aangan-background'] === '1';

/**
 * Every protected route: the server checks the session on every request (V5-24: no trusting the browser).
 * A sliding session (Remember me, admin) is renewed here, and its cookie with it.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly auth: AuthService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest<HttpRequest>();
    const touch = !this.reflector.getAllAndOverride<boolean>(NO_TOUCH, [context.getHandler(), context.getClass()]);
    const member = await this.resolve(req, http.getResponse<HttpResponse>(), touch);
    if (!member) throw new AuthError('NOT_LOGGED_IN', HttpStatus.UNAUTHORIZED);
    req.authMember = member;
    setRequestMember(member.userId, member.role);
    return true;
  }

  /** The member of this request's session, or null. Renews a sliding session's cookie; removes a dead cookie. */
  async resolve(req: HttpRequest, res: HttpResponse, touch = true): Promise<AuthMember | null> {
    const names = cookieNames(this.config);
    const cookie = req.headers.cookie;
    const token = readCookie(typeof cookie === 'string' ? cookie : undefined, names.session);
    const found = token ? await this.auth.fromSessionToken(token, touch && !isBackground(req)) : null;
    if (!found || !token) {
      // An old or broken cookie is removed, so the browser stops sending it.
      if (token) res.append('Set-Cookie', buildCookie(this.config, names.session, '', 0));
      return null;
    }
    if (found.renewedMaxAge !== undefined) {
      res.append('Set-Cookie', buildCookie(this.config, names.session, token, found.renewedMaxAge));
    }
    return found.member;
  }
}

/** The logged-in member of a route protected by SessionGuard. */
export const CurrentMember = createParamDecorator((_data: unknown, context: ExecutionContext): AuthMember => {
  const member = context.switchToHttp().getRequest<HttpRequest>().authMember;
  if (!member) throw new AuthError('NOT_LOGGED_IN', HttpStatus.UNAUTHORIZED);
  return member;
});
