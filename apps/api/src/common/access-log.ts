import { Logger } from '@nestjs/common';
import { currentRequest } from './request-context.js';
import { scrub } from './scrub.js';

interface HttpRequest {
  method: string;
  originalUrl: string;
  baseUrl?: string;
  route?: { path?: string };
}
interface HttpResponse {
  statusCode: number;
  once(event: 'finish', listener: () => void): void;
}

const logger = new Logger('Http');

/**
 * One structured log line per request (CLAUDE.md section 20 point 3): request ID, member ID, route, answer, time.
 * The route pattern is logged, never the query string, body, cookies or IP (no personal data). Health checks of the
 * hosting are not logged (they come every few seconds).
 */
export function accessLog(req: HttpRequest, res: HttpResponse, next: () => void): void {
  const started = process.hrtime.bigint();
  const context = currentRequest();
  res.once('finish', () => {
    const path = req.route?.path ? `${req.baseUrl ?? ''}${req.route.path}` : scrub((req.originalUrl.split('?')[0] ?? '').slice(0, 120));
    if (path.startsWith('/api/v1/health')) return;
    logger.log({
      requestId: context?.requestId,
      userId: context?.userId,
      method: req.method,
      route: path,
      status: res.statusCode,
      ms: Number((process.hrtime.bigint() - started) / 1_000_000n),
    });
  });
  next();
}
