import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { HelpController } from './help.controller.js';
import { ReferralService } from './referral.service.js';
import { ReportsService } from './reports.service.js';
import { RequirementsService } from './requirements.service.js';

/** Requirements, reports and "Invite friends" of a customer (Phase 3.8). */
@Module({ imports: [AuthModule, ListingsModule], controllers: [HelpController], providers: [RequirementsService, ReportsService, ReferralService], exports: [RequirementsService] })
export class HelpModule {}
