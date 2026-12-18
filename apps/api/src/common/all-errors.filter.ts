import { type ArgumentsHost, Catch, HttpException, Logger } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { randomBytes } from 'node:crypto';
import { reportError } from '../monitoring/error-reporting.js';
import { currentRequest } from './request-context.js';
import { scrub } from './scrub.js';

interface Response {
  status(code: number): { json(body: unknown): void };
}

/**
 * Last safety net (security audit, 17 Dec): an error nobody planned for never shows a stack trace, SQL or file path.
 * The person gets a plain answer with an error ID; the full error goes only to the server log under the same ID, so
 * support can find it. Planned refusals (HttpException) are handled by their own filters and keep their answers.
 * Phase 1.12: the log line also has the request ID, its text is scrubbed (no email / phone / code / token), and the
 * error goes to Sentry (alert) with the same error ID.
 */
@Catch()
export class AllErrorsFilter extends BaseExceptionFilter {
  private readonly log = new Logger('Error');

  override catch(exception: unknown, host: ArgumentsHost): void {
    if (exception instanceof HttpException || host.getType() !== 'http') {
      super.catch(exception, host);
      return;
    }
    const errorId = randomBytes(5).toString('hex');
    const request = currentRequest();
    const detail = scrub(exception instanceof Error ? (exception.stack ?? exception.message) : String(exception));
    this.log.error(`error ${errorId} request ${request?.requestId ?? '-'}: ${detail}`);
    reportError(exception, { errorId, requestId: request?.requestId, userId: request?.userId, role: request?.role });
    host.switchToHttp().getResponse<Response>().status(500).json({ statusCode: 500, code: 'INTERNAL_ERROR', errorId });
  }
}
