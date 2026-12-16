import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import {
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  getOptionsToken,
  getStorageToken,
  ThrottlerGuard,
  type ThrottlerLimitDetail,
  type ThrottlerModuleOptions,
  type ThrottlerRequest,
  type ThrottlerStorage,
} from '@nestjs/throttler';
import { cookieNames, readCookie } from '../auth/cookies.js';
import { APP_CONFIG, type AppConfig } from '../config.js';

/** Stricter per-IP limits for single routes (login / OTP); every other route gets `perIpPerMinute`. */
export type RateLimitRoute = 'login' | 'otpSend' | 'otpVerify';
const ROUTE_LIMIT = 'aangan:rateLimitRoute';
export const RateLimit = (route: RateLimitRoute) => SetMetadata(ROUTE_LIMIT, route);

const MINUTE = 60_000;
/** One Super Admin alert per IP / account and kind in this time, so an attack does not flood the log. */
const ALERT_EVERY_MS = 15 * MINUTE;

/**
 * The two counters (V5-24 anti-scraping, owner rule 16 Dec), limits from the env (config.rateLimits):
 * "ip" = every request per IP; "account" = every request of one logged-in session, from any IP.
 * Counters live in the API process now (one server); Part 12 moves them to Redis for several servers.
 */
export function throttlers(config: AppConfig): ThrottlerModuleOptions {
  const session = cookieNames(config).session;
  const sessionOf = (req: Record<string, unknown>) =>
    readCookie((req.headers as Record<string, string | undefined>).cookie, session);
  return [
    {
      name: 'ip',
      ttl: MINUTE,
      limit: config.rateLimits.perIpPerMinute,
      // Behind Cloudflare (live) the visitor IP is CF-Connecting-IP; otherwise the IP Express found (trust proxy).
      getTracker: (req) => {
        const cf = (req.headers as Record<string, string | undefined>)['cf-connecting-ip'];
        return config.trustCloudflareIp && cf && isIP(cf) ? cf : String(req.ip ?? '');
      },
    },
    {
      name: 'account',
      ttl: MINUTE,
      limit: config.rateLimits.perAccountPerMinute,
      skipIf: (context) => !sessionOf(context.switchToHttp().getRequest()),
      // The session token is never kept as a key, only its hash.
      getTracker: (req) => createHash('sha256').update(sessionOf(req) ?? '').digest('base64url'),
    },
  ];
}

@Injectable()
export class RateLimitGuard extends ThrottlerGuard {
  private readonly alerts = new Logger('RateLimit');
  private readonly alerted = new Map<string, number>();

  constructor(
    @Inject(getOptionsToken()) options: ThrottlerModuleOptions,
    @Inject(getStorageToken()) storage: ThrottlerStorage,
    reflector: Reflector,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {
    super(options, storage, reflector);
  }

  protected override handleRequest(props: ThrottlerRequest): Promise<boolean> {
    const route = this.route(props.context);
    if (route && props.throttler.name === 'ip') props = { ...props, limit: this.config.rateLimits[route] };
    return super.handleRequest(props);
  }

  protected override async throwThrottlingException(
    context: ExecutionContext,
    detail: ThrottlerLimitDetail,
  ): Promise<void> {
    const route = this.route(context);
    const kind = route ? 'many login / OTP tries' : 'too many requests (possible scraping or bulk download)';
    this.alert(kind, detail.tracker, detail.key.includes('account') ? 'account' : 'IP');
    const retryAfterSeconds = Math.max(1, Math.ceil(detail.timeToBlockExpire || detail.timeToExpire));
    throw new HttpException(
      { statusCode: HttpStatus.TOO_MANY_REQUESTS, code: 'TOO_MANY_REQUESTS', retryAfterSeconds },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }

  private route(context: ExecutionContext): RateLimitRoute | undefined {
    return this.reflector.getAllAndOverride<RateLimitRoute | undefined>(ROUTE_LIMIT, [
      context.getHandler(),
      context.getClass(),
    ]);
  }

  /** Super Admin alert (V5-24): in the log now, a real notification in Part 10. An account is named by a hash only. */
  private alert(kind: string, tracker: string, by: 'IP' | 'account'): void {
    const now = Date.now();
    const id = `${kind}|${tracker}`;
    if ((this.alerted.get(id) ?? 0) > now) return;
    for (const [key, until] of this.alerted) if (until <= now) this.alerted.delete(key);
    this.alerted.set(id, now + ALERT_EVERY_MS);
    const who = by === 'IP' ? `IP ${tracker}` : `account session ${tracker.slice(0, 10)}`;
    this.alerts.error(`SUPER ADMIN ALERT: ${kind} from ${who}`);
  }
}
