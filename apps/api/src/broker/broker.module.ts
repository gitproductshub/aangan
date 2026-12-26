import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { EnquiriesModule } from '../enquiries/enquiries.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { BrokerProfileController } from './broker-profile.controller.js';
import { BrokerProfileService } from './broker-profile.service.js';
import { CustomersController } from './customers.controller.js';
import { CustomersService } from './customers.service.js';
import { DealsController } from './deals.controller.js';
import { DealsService } from './deals.service.js';

/** The broker's own panel (Part 5). */
@Module({ imports: [AuthModule, EnquiriesModule, ListingsModule], controllers: [BrokerProfileController, CustomersController, DealsController], providers: [BrokerProfileService, CustomersService, DealsService] })
export class BrokerModule {}
