import { createHash } from 'node:crypto';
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
import { alertSuperAdmin } from '../monitoring/alerts.js';
import { GateService } from '../watch/gate.service.js';
import { clientIp, netOf } from './client-ip.js';

/** Stricter per-IP limits for single routes (login / OTP, looking for something); every other route gets the one for all requests of an IP. */
export type RateLimitRoute = 'login' | 'otpSend' | 'otpVerify' | 'search';
const ROUTE_LIMIT = 'aangan:rateLimitRoute';
export const RateLimit = (route: RateLimitRoute) => SetMetadata(ROUTE_LIMIT, route);

const MINUTE = 60_000;
/** One Super Admin alert per IP / account and kind in this time, so an attack does not flood the log. */
const ALERT_EVERY_MS = 15 * MINUTE;
/** Tries to log in or register are counted so long (V5-24 "ek IP se zyada login try"). */
const TRIES_MS = 15 * MINUTE;
/**
 * What a blocked connection may still ask: only what a login needs, so that Super Admin gets in from there too (anybody else is refused at the next
 * request), and our phone number. So many a minute, not more.
 */
const OPEN_WHEN_BLOCKED = new Set(['auth/login-options', 'auth/login/email', 'auth/google/start', 'auth/google/callback', 'auth/2fa', 'auth/2fa/complete', 'auth/2fa/cancel', 'auth/logout', 'captcha/config', 'otp/email/send', 'otp/email/verify', 'support/contact', 'app/version-policy']);
const WHEN_BLOCKED = 10;

const hashOf = (token: string) => createHash('sha256').update(token).digest('base64url');

/**
 * The two counters (V5-24 anti-scraping, owner rule 16 Dec); the limits come from the env (config.rateLimits) or from Super Admin (GateService):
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
      getTracker: (req) => clientIp(req as unknown as Parameters<typeof clientIp>[0], config.trustCloudflareIp),
    },
    {
      name: 'account',
      ttl: MINUTE,
      limit: config.rateLimits.perAccountPerMinute,
      skipIf: (context) => !sessionOf(context.switchToHttp().getRequest()),
      // The session token is never kept as a key, only its hash.
      getTracker: (req) => hashOf(sessionOf(req) ?? ''),
    },
  ];
}

interface Asked {
  ip?: string;
  headers: Record<string, string | undefined>;
  route?: { path?: string };
}

@Injectable()
export class RateLimitGuard extends ThrottlerGuard {
  private readonly alerts = new Logger('RateLimit');
  private readonly alerted = new Map<string, number>();
  private readonly tries = new Map<string, { until: number; count: number }>();

  constructor(
    @Inject(getOptionsToken()) options: ThrottlerModuleOptions,
    @Inject(getStorageToken()) storage: ThrottlerStorage,
    reflector: Reflector,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly gate: GateService,
  ) {
    super(options, storage, reflector);
  }

  override async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() === 'http') await this.refuseBlocked(context);
    return super.canActivate(context);
  }

  /** Blocked by Super Admin (P1 Security "blocked IP"). His own login always passes. */
  private async refuseBlocked(context: ExecutionContext): Promise<void> {
    const req = context.switchToHttp().getRequest<Asked>();
    if (!this.blocked(req)) return;
    const path = (req.route?.path ?? '').replace(/^\/api\/v1\//, '');
    if (path.startsWith('health') || OPEN_WHEN_BLOCKED.has(path)) return;
    if (await this.gate.isSuperAdmin(readCookie(req.headers.cookie, cookieNames(this.config).session))) return;
    throw new HttpException({ statusCode: HttpStatus.FORBIDDEN, code: 'IP_BLOCKED' }, HttpStatus.FORBIDDEN);
  }
  private blocked(req: Asked): boolean {
    return this.gate.isBlocked(netOf(clientIp(req, this.config.trustCloudflareIp)));
  }

  protected override handleRequest(props: ThrottlerRequest): Promise<boolean> {
    const route = this.route(props.context);
    const limits = this.gate.limits();
    if (props.throttler.name === 'account') return super.handleRequest({ ...props, limit: limits.perAccount });
    const req = props.context.switchToHttp().getRequest<Asked>();
    if (route && route !== 'search') this.tried(clientIp(req, this.config.trustCloudflareIp));
    const limit = route ? limits[route] : limits.perIp;
    return super.handleRequest({ ...props, limit: route && this.blocked(req) ? Math.min(limit, WHEN_BLOCKED) : limit });
  }

  /** Below the limit nobody is stopped, but so many tries from one connection are worth a look. */
  private tried(ip: string): void {
    const now = Date.now();
    let window = this.tries.get(ip);
    if (!window || window.until <= now) {
      for (const [key, { until }] of this.tries) if (until <= now) this.tries.delete(key);
      window = { until: now + TRIES_MS, count: 0 };
      this.tries.set(ip, window);
    }
    window.count++;
    const { tries } = this.gate.limits();
    // At 50, 100, 150 ...: the alert says how many it became.
    if (window.count % tries === 0) alertSuperAdmin(this.alerts, `${window.count} login / OTP tries in 15 minutes from IP ${ip}`, { kind: 'LOGIN', ip, number: window.count });
  }

  protected override async throwThrottlingException(
    context: ExecutionContext,
    detail: ThrottlerLimitDetail,
  ): Promise<void> {
    const route = this.route(context);
    const kind = route && route !== 'search' ? 'many login / OTP tries' : 'too many requests (possible scraping or bulk download)';
    const token = readCookie(context.switchToHttp().getRequest<Asked>().headers.cookie, cookieNames(this.config).session);
    this.alert(kind, detail.tracker, token && detail.tracker === hashOf(token) ? token : undefined);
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

  /** Super Admin alert (V5-24). In the log an account is named by a hash only. */
  private alert(kind: string, tracker: string, token: string | undefined): void {
    const now = Date.now();
    const id = `${kind}|${tracker}`;
    if ((this.alerted.get(id) ?? 0) > now) return;
    for (const [key, until] of this.alerted) if (until <= now) this.alerted.delete(key);
    this.alerted.set(id, now + ALERT_EVERY_MS);
    const words = `${kind} from ${token ? `account session ${tracker.slice(0, 10)}` : `IP ${tracker}`}`;
    if (!token) return alertSuperAdmin(this.alerts, words, { kind: 'TRAFFIC', ip: tracker });
    void this.gate
      .memberOf(token)
      .catch(() => undefined)
      .then((userId) => alertSuperAdmin(this.alerts, words, { kind: 'TRAFFIC', userId }));
  }
}
