import { type CallHandler, type ExecutionContext, Injectable, type NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Observable } from 'rxjs';
import { PUBLIC_WORDS } from './public-words.decorator.js';
import { refuseWord, WordsService } from './words.service.js';

/** Every text in a request, however deep it stands. */
const textsIn = (value: unknown): string[] => (typeof value === 'string' ? [value] : value !== null && typeof value === 'object' ? Object.values(value).flatMap(textsIn) : []);

/** One place for all: a route marked with `PublicWords()` refuses a text with a banned word before anything is saved. */
@Injectable()
export class PublicWordsInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly words: WordsService,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    if (this.reflector.get<boolean | undefined>(PUBLIC_WORDS, context.getHandler())) refuseWord(await this.words.current(), textsIn(context.switchToHttp().getRequest<{ body?: unknown }>().body));
    return next.handle();
  }
}
