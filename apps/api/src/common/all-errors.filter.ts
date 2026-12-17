import { type ArgumentsHost, Catch, HttpException, Logger } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { randomBytes } from 'node:crypto';

interface Response {
  status(code: number): { json(body: unknown): void };
}

/**
 * Last safety net (security audit, 17 Dec): an error nobody planned for never shows a stack trace, SQL or file path.
 * The person gets a plain answer with an error ID; the full error goes only to the server log under the same ID, so
 * support can find it. Planned refusals (HttpException) are handled by their own filters and keep their answers.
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
    const detail = exception instanceof Error ? (exception.stack ?? exception.message) : String(exception);
    this.log.error(`error ${errorId}: ${detail}`);
    host.switchToHttp().getResponse<Response>().status(500).json({ statusCode: 500, code: 'INTERNAL_ERROR', errorId });
  }
}
