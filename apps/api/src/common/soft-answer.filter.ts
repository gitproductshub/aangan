import { type ArgumentsHost, Catch, HttpException } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';

interface Request {
  headers: Record<string, string | string[] | undefined>;
}
interface Response {
  status(code: number): { json(body: unknown): void };
}

/** Header the website sends: "answer a refusal as 200, I read `refused` myself". */
const SOFT_ANSWER_HEADER = 'x-aangan-answer';

/**
 * Normal refusals ("no account with this email", "wrong code", "wait 30 seconds") are not errors for the website, but a
 * browser prints every 4xx answer as a red console line (owner, 16 Dec: no red line in the console). When the website
 * asks with `X-Aangan-Answer: soft`, a 4xx answer is sent as 200 with the same body plus `refused: true`; the website
 * turns it back into the same refusal. Every other client (tests, API docs, apps) keeps the normal 4xx status.
 * 5xx answers are never changed.
 */
@Catch(HttpException)
export class SoftAnswerFilter extends BaseExceptionFilter {
  override catch(exception: HttpException, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<Request>();
    const status = exception.getStatus();
    if (host.getType() !== 'http' || req.headers[SOFT_ANSWER_HEADER] !== 'soft' || status < 400 || status >= 500) {
      super.catch(exception, host);
      return;
    }
    const body = exception.getResponse();
    const detail = typeof body === 'string' ? { message: body } : (body as Record<string, unknown>);
    http.getResponse<Response>().status(200).json({ ...detail, statusCode: status, refused: true });
  }
}
