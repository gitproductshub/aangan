import { Module } from '@nestjs/common';
import { AccountModule } from '../account/account.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { MessagingModule } from '../messaging/messaging.module.js';
import { CompanyController } from './company.controller.js';
import { CompanyService } from './company.service.js';
import { TeamController } from './team.controller.js';
import { TeamService } from './team.service.js';

/** The builder's own panel (Part 6). */
@Module({ imports: [AccountModule, AuthModule, ListingsModule, MessagingModule], controllers: [CompanyController, TeamController], providers: [CompanyService, TeamService] })
export class BuilderModule {}
