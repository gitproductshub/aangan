import { type CallHandler, type ExecutionContext, Injectable, Logger, type NestInterceptor } from '@nestjs/common';
import type { Observable } from 'rxjs';
import type { AuthMember } from '../auth/auth.service.js';
import { DatabaseService } from '../database/database.service.js';
import { writeAudit } from './audit.js';

interface HttpRequest {
  method: string;
  baseUrl?: string;
  route?: { path?: string };
  authMember?: AuthMember;
}
interface HttpResponse {
  statusCode: number;
  once(event: 'finish', listener: () => void): void;
}

/** The bell of an admin (Phase 10.1): only about himself, nothing anybody could ask about later. */
const HIS_OWN = /^\/api\/v1\/news(\/|$)/;
const READS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * V5-24 / P7: every changing request of Super Admin and staff goes to the audit log (who, which route, the answer),
 * also when it was refused. The route pattern is kept, never the body or the address with its query (no personal data).
 * Written after the answer is sent, so it never slows the request; a failed write goes to the server log.
 */
@Injectable()
export class AdminAuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger('Audit');

  constructor(private readonly database: DatabaseService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() === 'http') {
      const http = context.switchToHttp();
      const req = http.getRequest<HttpRequest>();
      const member = req.authMember;
      if (member && (member.role === 'SUPER_ADMIN' || member.role === 'STAFF') && !READS.has(req.method)) {
        const res = http.getResponse<HttpResponse>();
        const route = `${req.baseUrl ?? ''}${req.route?.path ?? ''}` || 'unknown';
        if (HIS_OWN.test(route)) return next.handle();
        res.once('finish', () => {
          void this.database
            .run({ kind: 'member', userId: member.userId, role: member.role }, (db) =>
              writeAudit(db, {
                actorUserId: member.userId,
                actorRole: member.role,
                action: 'admin.request',
                entityType: 'route',
                entityId: `${req.method} ${route}`.slice(0, 200),
                details: { status: res.statusCode },
              }),
            )
            .catch(() => this.logger.error(`admin audit row could not be written (${req.method} ${route})`));
        });
      }
    }
    return next.handle();
  }
}
