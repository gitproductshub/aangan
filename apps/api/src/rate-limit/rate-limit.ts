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
/** While "only looking" is on, the ways in and out and the marks "seen" stay; everything else that changes something waits. */
const STAYS_OPEN = /^(auth\/(?!register|invite)|otp\/|captcha\/|account\/logout-all$|news\/)/;
/** A new property, or an old one again (Phase 10.6 "no new properties"): the member's own, and one that staff add for him. */
const NEW_LISTING = /^(my-listings(\/:id\/(send|again|copy))?|help-listings(\/:id\/send)?|(builder|developer)\/projects(\/:id\/send)?)$/;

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
  method: string;
  headers: Record<string, string | undefined>;
  route?: { path?: string };
  body?: { purpose?: unknown };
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
    if (context.getType() === 'http') await this.refuseClosed(context);
    return super.canActivate(context);
  }

  /** A blocked connection (P1 Security) or an emergency switch (P1 Master Control). Super Admin's own login always passes, and everybody can reach the login. */
  private async refuseClosed(context: ExecutionContext): Promise<void> {
    const req = context.switchToHttp().getRequest<Asked>();
    const code = this.closedFor(req);
    if (!code || (await this.gate.isSuperAdmin(readCookie(req.headers.cookie, cookieNames(this.config).session)))) return;
    throw new HttpException({ statusCode: HttpStatus.FORBIDDEN, code }, HttpStatus.FORBIDDEN);
  }
  private closedFor(req: Asked): string | null {
    const path = (req.route?.path ?? '').replace(/^\/api\/v1\//, '');
    if (path.startsWith('health')) return null;
    const stopped = this.gate.stopped();
    if (!OPEN_WHEN_BLOCKED.has(path)) {
      if (this.blocked(req)) return 'IP_BLOCKED';
      if (stopped.maintenance) return 'MAINTENANCE';
    }
    if (stopped.google && path === 'auth/google/start') return 'GOOGLE_OFF';
    if (req.method === 'GET') return null;
    if (stopped.readOnly && !STAYS_OPEN.test(path)) return 'READ_ONLY';
    if (stopped.signup && (/^auth\/register(\/check)?$/.test(path) || (path === 'otp/email/send' && req.body?.purpose === 'register'))) return 'SIGNUP_OFF';
    return stopped.listing && NEW_LISTING.test(path) ? 'LISTING_OFF' : null;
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
