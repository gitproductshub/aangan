import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { NewsSenderService } from './news-sender.service.js';
import { NewsSwitchService } from './news-switch.service.js';
import { NewsController, NewsSwitchController } from './news.controller.js';
import { NewsService } from './news.service.js';
import { PushService } from './push.service.js';

/** News for the members (V4-11; Part 10). The database writes them, so no other module has to call this one. */
@Module({ imports: [AuthModule], controllers: [NewsController, NewsSwitchController], providers: [NewsService, NewsSwitchService, NewsSenderService, PushService] })
export class NewsModule {}
