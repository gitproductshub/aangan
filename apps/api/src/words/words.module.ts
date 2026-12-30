import { Global, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { WordsController } from './words.controller.js';
import { WordsService } from './words.service.js';

/** Global: what is written for others is checked everywhere (`PublicWordsInterceptor`). */
@Global()
@Module({ imports: [AuthModule], controllers: [WordsController], providers: [WordsService], exports: [WordsService] })
export class WordsModule {}
