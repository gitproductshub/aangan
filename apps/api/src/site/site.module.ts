import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { CaptchaModule } from '../captcha/captcha.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { MapModule } from '../map/map.module.js';
import { MessagingModule } from '../messaging/messaging.module.js';
import { SiteController } from './site.controller.js';
import { SiteBuildersService } from './site-builders.service.js';
import { SiteBrokersService } from './site-brokers.service.js';
import { SiteMessagesService } from './site-messages.service.js';
import { SiteProjectsService } from './site-projects.service.js';
import { SiteService } from './site.service.js';
import { SiteVendorsService } from './site-vendors.service.js';
import { SiteWho } from './site-who.js';

/** The public website (Part 4). */
@Module({
  imports: [AuthModule, CaptchaModule, ListingsModule, MapModule, MessagingModule],
  controllers: [SiteController],
  providers: [SiteBrokersService, SiteBuildersService, SiteMessagesService, SiteProjectsService, SiteService, SiteVendorsService, SiteWho],
})
export class SiteModule {}
