import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { TicketsModule } from '../tickets/tickets.module.js';
import { FeaturedController } from './featured.controller.js';
import { FeaturedService } from './featured.service.js';

/** Featured places on the start page (P1 Plan and business; Phase 10.13). */
@Module({ imports: [AuthModule, TicketsModule], controllers: [FeaturedController], providers: [FeaturedService] })
export class FeaturedModule {}
