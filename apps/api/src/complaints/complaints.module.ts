import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { TicketsModule } from '../tickets/tickets.module.js';
import { ComplaintsController } from './complaints.controller.js';
import { ComplaintsService } from './complaints.service.js';

/** The queue of the complaints (P7; Phase 9.9). */
@Module({ imports: [AuthModule, ListingsModule, TicketsModule], controllers: [ComplaintsController], providers: [ComplaintsService] })
export class ComplaintsModule {}
