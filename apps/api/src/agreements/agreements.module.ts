import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { AgreementsController } from './agreements.controller.js';
import { AgreementsService } from './agreements.service.js';
import { BrokersService } from './brokers.service.js';
import { HelpingService } from './helping.service.js';

/** Agreements between two members, "Sell with a broker" and "Add a property for me" (V4, P5 Extra; Phase 3.9). */
@Module({ imports: [AuthModule, ListingsModule], controllers: [AgreementsController], providers: [AgreementsService, BrokersService, HelpingService] })
export class AgreementsModule {}
