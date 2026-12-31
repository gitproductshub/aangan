import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { AdminEventsController } from './admin-events.controller.js';
import { AdminEventsService } from './admin-events.service.js';
import { SiteEventsService } from './site-events.service.js';

/** Offers, expos and seminars on the website (P1 Plan and business; Phase 10.13). */
@Module({ imports: [AuthModule, ListingsModule], controllers: [AdminEventsController], providers: [AdminEventsService, SiteEventsService], exports: [SiteEventsService] })
export class EventsModule {}
