import {
  type CallHandler,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  type NestInterceptor,
  SetMetadata,
} from '@nestjs/common';
import { HTTP_CODE_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { catchError, from, mergeMap, type Observable, of } from 'rxjs';
import type { AuthMember } from '../auth/auth.service.js';
import { DatabaseService } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';

const IDEMPOTENT = 'aangan:idempotent';
/**
 * A changing route of a logged-in member that takes an Idempotency-Key (CLAUDE.md section 21 point 6). Every such
 * route must carry it, or be on the reviewed list in test/idempotency.e2e.spec.ts with its reason.
 */
export const Idempotent = () => SetMetadata(IDEMPOTENT, true);
export const isIdempotent = (handler: object): boolean => Reflect.getMetadata(IDEMPOTENT, handler) === true;

const KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KEEP_MS = 24 * 60 * 60_000;

interface HttpRequest {
  method: string;
  headers: Record<string, string | string[] | undefined>;
  baseUrl?: string;
  route?: { path?: string };
  authMember?: AuthMember;
}
interface HttpResponse {
  status(code: number): void;
  setHeader(name: string, value: string): void;
}

/**
 * Same key again = the first answer again, the work is not done twice (double tap, the website's retry after a lost
 * answer). Running = 409 "still working"; another route with the same key = 422. A failed first try frees the key,
 * so the retry really runs. Without a key the route works as before (old app versions).
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly database: DatabaseService,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    if (context.getType() !== 'http' || !this.reflector.get<boolean>(IDEMPOTENT, context.getHandler())) return next.handle();
    const http = context.switchToHttp();
    const req = http.getRequest<HttpRequest>();
    const res = http.getResponse<HttpResponse>();
    const member = req.authMember;
    const header = req.headers['idempotency-key'];
    if (!member || header === undefined) return next.handle();
    if (typeof header !== 'string' || !KEY.test(header)) {
      throw new HttpException({ code: 'IDEMPOTENCY_KEY_INVALID' }, HttpStatus.BAD_REQUEST);
    }
    const key = header.toLowerCase();
    const route = `${req.method} ${req.baseUrl ?? ''}${req.route?.path ?? ''}`;
    const actor = { kind: 'member' as const, userId: member.userId, role: member.role };

    const claimed = await this.database.run(actor, async (db) => {
      await db.idempotencyKey.deleteMany({ where: { userId: member.userId, createdAt: { lt: new Date(Date.now() - KEEP_MS) } } });
      const made = await db.idempotencyKey.createMany({ data: { userId: member.userId, key, route }, skipDuplicates: true });
      return made.count === 1 ? null : db.idempotencyKey.findUnique({ where: { userId_key: { userId: member.userId, key } } });
    });
    if (claimed) {
      if (claimed.route !== route) throw new HttpException({ code: 'IDEMPOTENCY_KEY_REUSED' }, HttpStatus.UNPROCESSABLE_ENTITY);
      if (claimed.statusCode === null) throw new HttpException({ code: 'IDEMPOTENCY_IN_PROGRESS' }, HttpStatus.CONFLICT);
      res.status(claimed.statusCode);
      res.setHeader('Idempotent-Replayed', 'true');
      return of(claimed.response ?? undefined);
    }

    const status: number =
      Reflect.getMetadata(HTTP_CODE_METADATA, context.getHandler()) ?? (req.method === 'POST' ? HttpStatus.CREATED : HttpStatus.OK);
    return next.handle().pipe(
      mergeMap((body: unknown) =>
        from(
          this.database
            .run(actor, (db) =>
              db.idempotencyKey.updateMany({
                where: { userId: member.userId, key },
                data: { statusCode: status, response: (body ?? undefined) as Prisma.InputJsonValue | undefined },
              }),
            )
            .then(() => body),
        ),
      ),
      catchError((error: unknown) =>
        from(
          this.database
            .run(actor, (db) => db.idempotencyKey.deleteMany({ where: { userId: member.userId, key } }))
            .catch(() => undefined)
            .then(() => {
              throw error;
            }),
        ),
      ),
    );
  }
}
