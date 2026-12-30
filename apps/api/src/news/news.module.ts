import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { NewsSenderService } from './news-sender.service.js';
import { NewsController } from './news.controller.js';
import { NewsService } from './news.service.js';
import { PushService } from './push.service.js';

/** News for the members (V4-11; Part 10). The database writes them, so no other module has to call this one. */
@Module({ imports: [AuthModule], controllers: [NewsController], providers: [NewsService, NewsSenderService, PushService] })
export class NewsModule {}
