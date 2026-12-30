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
import { AdminOwnController, OwnController } from './own.controller.js';
import { OwnService } from './own.service.js';
import { ProjectOffersService } from './project-offers.service.js';
import { ProjectSalesController } from './project-sales.controller.js';
import { ProjectSalesService } from './project-sales.service.js';
import { ProjectSharesController } from './project-shares.controller.js';
import { ProjectSharesService } from './project-shares.service.js';
import { ProjectWorksController } from './project-works.controller.js';
import { ProjectWorksService } from './project-works.service.js';

/** Agreements between two members, "Sell with a broker" and "Add a property for me" (V4, P5 Extra; Phase 3.9). */
@Module({ imports: [AuthModule, ListingsModule], controllers: [AgreementsController, AdminAgreementsController, NetworkController, ProjectSharesController, ProjectSalesController, ProjectWorksController, OwnController, AdminOwnController], providers: [AdminAgreementsService, AgreementsService, BrokersService, HelpingService, NeedsService, NetworkService, OwnService, ProjectOffersService, ProjectSalesService, ProjectSharesService, ProjectWorksService], exports: [AgreementsService] })
export class AgreementsModule {}
