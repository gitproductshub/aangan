import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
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

/**
 * Every protected route: the server checks the session on every request (V5-24: no trusting the browser).
 * A sliding session (Remember me, admin) is renewed here, and its cookie with it.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest<HttpRequest>();
    const member = await this.resolve(req, http.getResponse<HttpResponse>());
    if (!member) throw new AuthError('NOT_LOGGED_IN', HttpStatus.UNAUTHORIZED);
    req.authMember = member;
    return true;
  }

  /** The member of this request's session, or null. Renews a sliding session's cookie; removes a dead cookie. */
  async resolve(req: HttpRequest, res: HttpResponse): Promise<AuthMember | null> {
    const names = cookieNames(this.config);
    const cookie = req.headers.cookie;
    const token = readCookie(typeof cookie === 'string' ? cookie : undefined, names.session);
    const found = token ? await this.auth.fromSessionToken(token) : null;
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
