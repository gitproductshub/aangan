import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { AdminAgreementsController } from './admin-agreements.controller.js';
import { AdminAgreementsService } from './admin-agreements.service.js';
import { AgreementsController } from './agreements.controller.js';
import { AgreementsService } from './agreements.service.js';
import { BrokersService } from './brokers.service.js';
import { HelpingService } from './helping.service.js';
import { NeedsService } from './needs.service.js';
import { NetworkController } from './network.controller.js';
import { NetworkService } from './network.service.js';

/** Agreements between two members, "Sell with a broker" and "Add a property for me" (V4, P5 Extra; Phase 3.9). */
@Module({ imports: [AuthModule, ListingsModule], controllers: [AgreementsController, AdminAgreementsController, NetworkController], providers: [AdminAgreementsService, AgreementsService, BrokersService, HelpingService, NeedsService, NetworkService] })
export class AgreementsModule {}
